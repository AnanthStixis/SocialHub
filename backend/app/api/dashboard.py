from collections import Counter
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.deps import get_current_user, require_roles
from app.core.access import can_access, visible_posts
from app.services.schedules import awaiting_publish
from app.models.post import Post, PostPlatform
from app.models.social import SocialAccount
from app.models.workflow import AuditLog, Notification, ScheduledPost
from app.models.enums import PostStatus, PlatformContentStatus, SocialAccountStatus, RoleName

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("")
def get_dashboard(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    visible = visible_posts(current_user)
    mine = PostPlatform.post_id.in_(select(Post.id).where(visible))

    def count(status: PostStatus) -> int:
        return db.scalar(select(func.count()).select_from(Post).where(Post.status == status, Post.deleted_at.is_(None), visible)) or 0

    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)

    published_today = db.scalar(
        select(func.count())
        .select_from(PostPlatform)
        .where(mine, PostPlatform.status == PlatformContentStatus.PUBLISHED, PostPlatform.published_at >= today_start)
    ) or 0
    failed_today = db.scalar(
        select(func.count())
        .select_from(PostPlatform)
        .where(mine, PostPlatform.status == PlatformContentStatus.FAILED, PostPlatform.updated_at >= today_start)
    ) or 0
    connected_accounts = db.scalar(
        select(func.count()).select_from(SocialAccount).where(SocialAccount.status == SocialAccountStatus.CONNECTED, SocialAccount.deleted_at.is_(None))
    ) or 0

    trends, breakdown = _trends_and_breakdown(db, today_start, visible)

    return {
        "trends": trends,
        "breakdown": breakdown,
        "total_posts": db.scalar(select(func.count()).select_from(Post).where(Post.deleted_at.is_(None), visible)) or 0,
        "drafts": count(PostStatus.DRAFT),
        "new": count(PostStatus.NEW),
        "ready_review": count(PostStatus.READY_TO_REVIEW),
        "ready_publish": count(PostStatus.READY_TO_PUBLISH),
        "scheduled": db.scalar(select(func.count()).select_from(Post).where(awaiting_publish(), Post.deleted_at.is_(None), visible)) or 0,
        "published": count(PostStatus.PUBLISHED),
        "failed": count(PostStatus.FAILED) + count(PostStatus.PARTIALLY_PUBLISHED),
        "published_today": published_today,
        "failed_today": failed_today,
        "connected_accounts": connected_accounts,
    }


TREND_DAYS = 14

# Dashboard cards that count posts by their current status.
STATUS_CARDS = {
    "new": PostStatus.NEW,
    "drafts": PostStatus.DRAFT,
    "ready_review": PostStatus.READY_TO_REVIEW,
    "ready_publish": PostStatus.READY_TO_PUBLISH,
}

@router.get("/whats-new", dependencies=[Depends(require_roles(RoleName.ADMIN.value, RoleName.PUBLISHER.value))])
def whats_new(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    """Posts that are New, Draft, Ready to Review or Ready to Publish, latest first."""
    posts = db.scalars(
        select(Post)
        .where(Post.status.in_(list(STATUS_CARDS.values())), Post.deleted_at.is_(None))
        .order_by(Post.updated_at.desc())
        .limit(20)
    ).all()
    return [
        {
            "id": p.id,
            "title": p.idea,
            "status": p.status.value,
            "updated_at": p.updated_at,
            "by": p.created_by_name,
            "can_open": can_access(current_user, p),  # Publishers only open some of these
        }
        for p in posts
    ]


@router.get("/changes")
def change_stamp(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    """A cheap value that differs whenever something changed, so open screens know to reload."""
    last = db.scalar(select(func.max(AuditLog.created_at)))
    alerts = db.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == current_user.id)) or 0
    return {"stamp": f"{last.isoformat() if last else ''}:{alerts}"}


def _series(days: list[str], dates) -> list[int]:
    counts = Counter(d.strftime("%Y-%m-%d") for d in dates if d)
    return [counts.get(day, 0) for day in days]


def _trends_and_breakdown(db: Session, today_start: datetime, visible):
    """Daily counts for the last 14 days (oldest first) per KPI, plus a
    per-platform split of each KPI's current value for the hover popup."""
    since = today_start - timedelta(days=TREND_DAYS - 1)
    days = [(since + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(TREND_DAYS)]

    visible_ids = select(Post.id).where(visible)
    mine = PostPlatform.post_id.in_(visible_ids)
    scheduled_created = db.scalars(select(ScheduledPost.created_at).where(ScheduledPost.post_id.in_(visible_ids), ScheduledPost.created_at >= since)).all()
    published_at = db.scalars(select(PostPlatform.published_at).where(mine, PostPlatform.status == PlatformContentStatus.PUBLISHED, PostPlatform.published_at >= since)).all()
    failed_at = db.scalars(select(PostPlatform.updated_at).where(mine, PostPlatform.status == PlatformContentStatus.FAILED, PostPlatform.updated_at >= since)).all()

    accounts = db.execute(
        select(SocialAccount.platform, SocialAccount.created_at).where(SocialAccount.status == SocialAccountStatus.CONNECTED, SocialAccount.deleted_at.is_(None))
    ).all()
    connected_daily = _series(days, [c for _, c in accounts])
    base = sum(1 for _, c in accounts if c < since)
    connected, running = [], base
    for n in connected_daily:  # cumulative: accounts connected up to each day
        running += n
        connected.append(running)

    def split(rows) -> dict[str, int]:
        return dict(Counter(p.value for p in rows))

    sched_platforms = db.scalars(
        select(PostPlatform.platform).join(Post, Post.id == PostPlatform.post_id).where(awaiting_publish(), Post.deleted_at.is_(None), visible)
    ).all()
    pub_today = db.scalars(select(PostPlatform.platform).where(mine, PostPlatform.status == PlatformContentStatus.PUBLISHED, PostPlatform.published_at >= today_start)).all()
    fail_today = db.scalars(select(PostPlatform.platform).where(mine, PostPlatform.status == PlatformContentStatus.FAILED, PostPlatform.updated_at >= today_start)).all()

    status_series, status_split = {}, {}
    for key, value in STATUS_CARDS.items():
        match = (Post.status == value, Post.deleted_at.is_(None), visible)
        status_series[key] = _series(days, db.scalars(select(Post.created_at).where(*match, Post.created_at >= since)).all())
        status_split[key] = split(db.scalars(select(PostPlatform.platform).join(Post, Post.id == PostPlatform.post_id).where(*match)).all())

    return (
        {
            **status_series,
            "days": days,
            "scheduled": _series(days, scheduled_created),
            "published": _series(days, published_at),
            "failed": _series(days, failed_at),
            "connected": connected,
        },
        {
            **status_split,
            "scheduled": split(sched_platforms),
            "published": split(pub_today),
            "failed": split(fail_today),
            "connected": split(p for p, _ in accounts),
        },
    )
