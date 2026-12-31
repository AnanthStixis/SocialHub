"""Scheduled posts start as New and wait for review: they publish at their time only
if someone has marked them Ready to Publish, and fail otherwise."""
from datetime import timedelta
from sqlalchemy import select
from app.models.enums import PostStatus
from app.models.post import Post
from app.models.workflow import ScheduledPost

REMINDER_LEAD = timedelta(days=2)
# SCHEDULED is only found on posts scheduled before the review step existed.
APPROVED = (PostStatus.READY_TO_PUBLISH, PostStatus.SCHEDULED)
PENDING = (PostStatus.NEW, PostStatus.READY_TO_REVIEW, *APPROVED)


def awaiting_publish():
    """SQL condition: the post has a schedule that hasn't run yet."""
    active = select(ScheduledPost.post_id).where(ScheduledPost.cancelled.is_(False))
    return Post.status.in_(PENDING) & Post.id.in_(active)


def cancel_schedules(post: Post) -> None:
    for sp in post.scheduled_posts:
        sp.cancelled = True
