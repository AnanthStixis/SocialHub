"""In-app and email alerts about scheduled posts, for Admins and Publishers."""
import logging
import threading
from datetime import datetime, timezone
from html import escape
from zoneinfo import ZoneInfo
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.models.enums import NotificationType
from app.models.post import Post
from app.models.user import User
from app.services.email import EmailError, send_email, smtp_configured
from app.services.notifications import notify

logger = logging.getLogger("alerts")


def local_time(when: datetime, zone: str) -> str:
    try:
        when = when.astimezone(ZoneInfo(zone))
    except Exception:  # noqa: BLE001 - unknown zone, or no tz database on this machine
        when, zone = when.astimezone(timezone.utc), "UTC"
    return f"{when:%b %d, %Y at %H:%M} ({zone})"


def _recipients(db: Session, also: tuple[str, ...]) -> list[User]:
    users = db.scalars(select(User).where(User.deleted_at.is_(None), User.is_active.is_(True))).all()
    return [u for u in users if u.id in also or {"ADMIN", "PUBLISHER"} & set(u.role_names)]


def _send_all(emails: list[str], subject: str, html: str, text: str) -> None:
    for to in emails:
        try:
            send_email(to, subject, html, text)
        except EmailError as exc:
            logger.warning("Alert email not sent: %s", exc)


def alert_staff(
    db: Session, post: Post, type_: NotificationType, title: str, body: str, also: tuple[str, ...] = (),
    exclude: str | None = None, email: bool = True,
) -> None:
    """Commits the in-app alerts, then emails in the background so a slow or
    failing mail server never holds up scheduling or publishing."""
    users = [u for u in _recipients(db, also) if u.id != exclude]
    for user in users:
        notify(db, user.id, type_, title, body, "Post", post.id)
    db.commit()
    if not email or not smtp_configured():
        return
    link = f"{get_settings().FRONTEND_URL.rstrip('/')}/compose/{post.id}"
    html = f'<p>{escape(body)}</p><p><a href="{escape(link)}">Open the post</a></p>'
    threading.Thread(target=_send_all, args=([u.email for u in users], title, html, f"{body}\n\n{link}"), daemon=True).start()
