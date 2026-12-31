"""Admin-only history of who did what and when, read from the audit log."""
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.deps import require_roles
from app.db.session import get_db
from app.models.enums import AuditAction, RoleName
from app.models.post import Post, PostPlatform
from app.models.social import SocialAccount
from app.models.user import User
from app.models.workflow import AuditLog
from app.schemas.pagination import Page
from app.services.publishing import account_results

router = APIRouter(prefix="/api/activity", tags=["activity"], dependencies=[Depends(require_roles(RoleName.ADMIN.value))])

A = AuditAction
CATEGORIES = {
    "posts": [A.POST_CREATED, A.POST_EDITED, A.AI_GENERATED, A.POST_DELETED, A.SCHEDULED],
    "publishing": [A.PUBLISH_STARTED, A.PUBLISH_SUCCESS, A.PUBLISH_FAILED],
    "team": [A.USER_CREATED, A.USER_UPDATED, A.USER_DELETED],
    "accounts": [A.SOCIAL_ACCOUNT_CONNECTED, A.SOCIAL_ACCOUNT_DISCONNECTED],
}


class ActivityOut(BaseModel):
    id: str
    created_at: datetime
    actor_name: str
    actor_role: str | None
    category: str
    summary: str
    target: str | None
    post_id: str | None
    accounts: list[dict] = []  # for publishing results: {platform, name, ok}


def _title(value: str) -> str:
    return value.replace("PARTIALLY_PUBLISHED", "FAILED").replace("_", " ").title().replace("To ", "to ")


def describe(action: AuditAction, meta: dict) -> str:
    """One plain sentence fragment saying what happened."""
    event = meta.get("event")
    if event == "schedule_cancelled":
        return "Cancelled the schedule"
    if event == "media_added":
        return f"Added media ({meta.get('file')})"
    if event == "media_removed":
        return f"Removed media ({meta.get('file')})"
    if event == "not_approved":
        return "Failed: not marked Ready to Publish before the scheduled time"
    if event == "retry":
        result = "succeeded" if action == A.PUBLISH_SUCCESS else "failed"
        return f"Retried {_title(meta.get('platform', ''))} publishing, which {result}"
    if event in ("disabled", "enabled"):
        return f"{event.title()} a team member"

    if action == A.POST_EDITED:
        if meta.get("status_to"):
            return f"Changed status from {_title(meta['status_from'])} to {_title(meta['status_to'])}"
        if meta.get("content"):
            return f"Edited {_title(meta['content'])} content"
        if meta.get("added_platform"):
            return f"Added {_title(meta['added_platform'])} to the post"
        if meta.get("removed_platform"):
            return f"Removed {_title(meta['removed_platform'])} from the post"
        return "Edited the post"
    if action == A.SCHEDULED:
        when = meta.get("scheduled_at")
        if not when:
            return "Scheduled the post"
        return f"Scheduled for {datetime.fromisoformat(when).astimezone():%d %b %Y, %H:%M}"
    if action == A.AI_GENERATED:
        return "Generated content with AI"
    if action == A.USER_UPDATED:
        if meta.get("role_to"):
            return f"Changed role from {_title(meta.get('role_from') or 'none')} to {_title(meta['role_to'])}"
        return "Updated a team member"

    text = {
        A.POST_CREATED: "Created a draft" if meta.get("status") == "DRAFT" else "Created the post",
        A.POST_DELETED: "Deleted the post",
        A.PUBLISH_STARTED: "Started publishing",
        A.PUBLISH_SUCCESS: "Published successfully",
        A.PUBLISH_FAILED: "Publishing failed on some platforms" if meta.get("partial") else "Publishing failed",
        A.USER_CREATED: "Added a team member",
        A.USER_DELETED: "Deleted a team member",
        A.SOCIAL_ACCOUNT_CONNECTED: "Connected a social account",
        A.SOCIAL_ACCOUNT_DISCONNECTED: "Disconnected a social account",
    }[action]
    return text


def _published_to(db: Session, log: AuditLog, meta: dict, post: Post | None) -> list[dict]:
    """The accounts behind a publishing result. Older entries didn't record them, so
    they are read from the post as it stands."""
    if log.action not in (A.PUBLISH_SUCCESS, A.PUBLISH_FAILED) or meta.get("event") == "not_approved":
        return []
    if "accounts" in meta:
        return meta["accounts"]
    rows = post.platforms if post else []
    if meta.get("event") == "retry":
        rows = [pp for pp in rows if pp.platform.value == meta.get("platform")]
    return account_results(db, rows)


def _post_entities(condition):
    """Entity ids in the log that belong to posts matching `condition`."""
    post_ids = select(Post.id).where(condition)
    return or_(
        AuditLog.entity_id.in_(post_ids),
        # Older entries point at a platform row instead of the post.
        AuditLog.entity_id.in_(select(PostPlatform.id).where(PostPlatform.post_id.in_(post_ids))),
    )


@router.get("", response_model=Page[ActivityOut])
def list_activity(
    user_id: str | None = None,
    category: Literal["posts", "publishing", "team", "accounts"] | None = None,
    post_id: str | None = None,
    search: str | None = Query(default=None, max_length=100),
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = select(AuditLog)
    if user_id:
        query = query.where(AuditLog.user_id == user_id)
    if category:
        query = query.where(AuditLog.action.in_(CATEGORIES[category]))
    if post_id:
        query = query.where(_post_entities(Post.id == post_id))
    if search and search.strip():
        term = f"%{search.strip().replace('%', '').replace('_', '')}%"
        query = query.where(_post_entities(Post.idea.ilike(term)))
    if date_from:
        query = query.where(AuditLog.created_at >= date_from)
    if date_to:
        query = query.where(AuditLog.created_at < date_to)

    total = db.scalar(select(func.count()).select_from(query.subquery()))
    logs = db.scalars(query.order_by(AuditLog.created_at.desc()).offset((page - 1) * page_size).limit(page_size)).all()

    ids = {log.entity_id for log in logs if log.entity_id}
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_(ids | {log.user_id for log in logs if log.user_id})))}
    posts = {p.id: p for p in db.scalars(select(Post).where(Post.id.in_(ids)))}
    rows = db.execute(select(PostPlatform.id, Post).join(Post, PostPlatform.post_id == Post.id).where(PostPlatform.id.in_(ids))).all()
    posts.update({platform_id: post for platform_id, post in rows})
    accounts = {a.id: a for a in db.scalars(select(SocialAccount).where(SocialAccount.id.in_(ids)))}

    items = []
    for log in logs:
        meta = log.metadata_json or {}
        actor = users.get(log.user_id)
        post = posts.get(log.entity_id)
        target, link = None, None
        if post:
            target, link = post.idea, post.id
        elif log.entity_type == "User" and log.entity_id in users:
            target = users[log.entity_id].full_name
        elif log.entity_id in accounts:
            target = accounts[log.entity_id].account_name
        actor_name = actor.full_name if actor else "System"
        summary = describe(log.action, meta)
        if meta.get("automatic") and actor:
            actor_name, summary = "System", f"{summary} (scheduled by {actor.full_name})"
            actor = None
        items.append(ActivityOut(
            id=log.id,
            created_at=log.created_at,
            actor_name=actor_name,
            actor_role=actor.role_names[0] if actor and actor.role_names else None,
            category=next(name for name, actions in CATEGORIES.items() if log.action in actions),
            summary=summary,
            target=target,
            post_id=link,
            accounts=_published_to(db, log, meta, post),
        ))
    return Page(items=items, total=total or 0, page=page, page_size=page_size)
