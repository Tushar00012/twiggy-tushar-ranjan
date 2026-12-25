import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.commerce.errors import CommerceError
from app.config import Settings, get_settings

log = logging.getLogger(__name__)

OUTBOX: list[dict] = []


def _backend(settings: Settings) -> str:
    if settings.email_backend != "auto":
        return settings.email_backend
    if settings.smtp_user and settings.smtp_password:
        return "smtp"
    return "unavailable" if settings.serverless else "console"


def _message(settings: Settings, to: str, code: str) -> EmailMessage:
    minutes = settings.code_ttl_minutes
    message = EmailMessage()
    message["Subject"] = f"{code} is your Twiggy code"
    message["From"] = f"Twiggy Genie <{settings.mail_from or settings.smtp_user}>"
    message["To"] = to
    message.set_content(
        f"Your Twiggy verification code is {code}\n\n"
        f"It expires in {minutes} minutes. If you didn't try to sign up for Twiggy, you can ignore this email."
    )
    message.add_alternative(
        f"""<div style="font-family:system-ui,sans-serif;max-width:420px;margin:auto;padding:24px;color:#0f172a">
<h2 style="margin:0 0 8px;color:#1B5E2B">Twiggy Genie</h2>
<p style="margin:0 0 16px">Use this code to finish signing up:</p>
<p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:0 0 16px">{code}</p>
<p style="margin:0;color:#475569;font-size:14px">It expires in {minutes} minutes. If you didn't try to sign up for Twiggy, you can ignore this email.</p>
</div>""",
        subtype="html",
    )
    return message


AUTH_HINT = (
    "Gmail refused the login. SMTP_PASSWORD must be a 16-letter Google App password "
    "(Google Account > Security > 2-Step Verification > App passwords), not your normal Gmail password"
)


def _send_on(settings: Settings, port: int, message: EmailMessage) -> None:
    context = ssl.create_default_context()
    password = settings.smtp_password.replace(" ", "").strip().strip("\"'")
    if port == 465:
        with smtplib.SMTP_SSL(settings.smtp_host, port, context=context, timeout=15) as smtp:
            smtp.login(settings.smtp_user.strip(), password)
            smtp.send_message(message)
    else:
        with smtplib.SMTP(settings.smtp_host, port, timeout=15) as smtp:
            smtp.starttls(context=context)
            smtp.login(settings.smtp_user.strip(), password)
            smtp.send_message(message)


def _send_smtp(settings: Settings, message: EmailMessage) -> None:
    try:
        _send_on(settings, settings.smtp_port, message)
    except smtplib.SMTPAuthenticationError:
        raise
    except (smtplib.SMTPServerDisconnected, smtplib.SMTPConnectError, OSError) as first:
        if settings.smtp_port != 465:
            raise
        log.warning("Port 465 failed (%s: %s); retrying on 587 with STARTTLS", type(first).__name__, first)
        _send_on(settings, 587, message)


async def send_code_email(to: str, code: str) -> None:
    settings = get_settings()
    backend = _backend(settings)
    if backend == "memory":
        OUTBOX.append({"to": to, "code": code})
        return
    if backend == "console":
        log.warning("Email sending is not configured. Verification code for %s: %s", to, code)
        return
    if backend == "unavailable":
        raise CommerceError("email_unavailable", "Email verification isn't set up on the server yet")
    try:
        await asyncio.to_thread(_send_smtp, settings, _message(settings, to, code))
    except smtplib.SMTPAuthenticationError as error:
        log.error("%s (server said: %s)", AUTH_HINT, error.smtp_error.decode(errors="replace") if isinstance(error.smtp_error, bytes) else error)
        raise CommerceError("email_send_failed", "We couldn't send the code right now. Try again in a minute") from error
    except (smtplib.SMTPException, OSError) as error:
        log.error("Sending verification email failed (%s): %s", type(error).__name__, error)
        raise CommerceError("email_send_failed", "We couldn't send the code right now. Try again in a minute") from error
