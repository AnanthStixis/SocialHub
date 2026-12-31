import asyncio
import logging
from datetime import datetime, timezone
from sqlalchemy import select
from app.db.session import SessionLocal
from app.models.workflow import ScheduledPost
from app.models.enums import AuditAction, NotificationType, PlatformContentStatus, PostStatus
from app.services.audit import record_audit
from app.services.alerts import alert_staff, local_time
from app.services.publishing import publish_post
from app.services.schedules import APPROVED, PENDING, REMINDER_LEAD

logger = logging.getLogger("scheduler")

POLL_INTERVAL_SECONDS = 30
NOT_APPROVED = "Not marked Ready to Publish before the scheduled time."


def _send_reminders(db, now: datetime) -> None:
    soon = db.scalars(
        select(ScheduledPost).where(
            ScheduledPost.cancelled.is_(False),
            ScheduledPost.reminder_sent_at.is_(None),
            ScheduledPost.scheduled_at > now,
            ScheduledPost.scheduled_at <= now + REMINDER_LEAD,
        )
    ).all()
    for sp in soon:
        post = sp.post
        if post.deleted_at is not None or post.status not in PENDING:
            continue
        sp.reminder_sent_at = now
        todo = "It is approved." if post.status in APPROVED else "Set it to Ready to Publish before then, or it will fail."
        alert_staff(
            db, post, NotificationType.SCHEDULED, "Scheduled post due soon",
            f'"{post.idea}" is due on {local_time(sp.scheduled_at, sp.timezone)}. {todo}', (sp.created_by,),
        )


def _run(db, sp: ScheduledPost) -> None:
    post = sp.post
    when = local_time(sp.scheduled_at, sp.timezone)
    if post.status in APPROVED:
        publish_post(db, post, platforms=None, user_id=sp.created_by, automatic=True)
        sp.cancelled = True
        if post.status == PostStatus.PUBLISHED:
            alert_staff(db, post, NotificationType.PUBLISHED, "Scheduled post published", f'"{post.idea}" was published as scheduled for {when}.')
        else:
            alert_staff(db, post, NotificationType.PUBLISH_FAILED, "Scheduled post failed", f'"{post.idea}", due on {when}, could not be published everywhere. Open it to see why.')
    else:
        sp.cancelled = True
        post.status = PostStatus.FAILED
        for pp in post.platforms:
            if pp.status != PlatformContentStatus.PUBLISHED:
                pp.status = PlatformContentStatus.FAILED
                pp.error_message = NOT_APPROVED
        record_audit(db, None, AuditAction.PUBLISH_FAILED, "Post", post.id, metadata={"event": "not_approved"})
        alert_staff(db, post, NotificationType.PUBLISH_FAILED, "Scheduled post failed", f'"{post.idea}", due on {when}: {NOT_APPROVED}', (sp.created_by,))


def run_due_scheduled_posts() -> int:
    """Send reminders, then publish or fail every post whose schedule is due.
    Returns the number of due posts handled."""
    db = SessionLocal()
    handled = 0
    try:
        now = datetime.now(timezone.utc)
        _send_reminders(db, now)
        due = db.scalars(
            select(ScheduledPost).where(ScheduledPost.cancelled.is_(False), ScheduledPost.scheduled_at <= now)
        ).all()
        for sp in due:
            if sp.post.deleted_at is None and sp.post.status in PENDING:
                try:
                    _run(db, sp)
                    handled += 1
                except Exception:
                    logger.exception("Failed to run scheduled post %s", sp.post_id)
                    db.rollback()
            sp.cancelled = True
            db.commit()
    finally:
        db.close()
    return handled


async def scheduler_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(run_due_scheduled_posts)
        except Exception:
            logger.exception("Scheduler tick failed")
        await asyncio.sleep(POLL_INTERVAL_SECONDS)
