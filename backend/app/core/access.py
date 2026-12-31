"""Which posts each role may see.

Admin: every post. Publisher: every user's posts that are Ready to Review, plus
direct access to their own. Creator (and anyone without a role): only their own.
"""
from sqlalchemy import true
from app.models.enums import PostStatus
from app.models.post import Post
from app.models.user import User


def visible_posts(user: User):
    """SQL condition on Post for lists, counts and reports."""
    if "ADMIN" in user.role_names:
        return true()
    if "PUBLISHER" in user.role_names:
        return Post.status == PostStatus.READY_TO_REVIEW
    return Post.created_by == user.id


def can_access(user: User, post: Post) -> bool:
    """Whether the user may open or act on one post."""
    if "ADMIN" in user.role_names or post.created_by == user.id:
        return True
    return "PUBLISHER" in user.role_names and post.status == PostStatus.READY_TO_REVIEW


def require_re_review(user: User, post: Post) -> None:
    """A Creator's change to an approved post sends it back for review."""
    if post.status == PostStatus.READY_TO_PUBLISH and not {"ADMIN", "PUBLISHER"} & set(user.role_names):
        post.status = PostStatus.READY_TO_REVIEW
