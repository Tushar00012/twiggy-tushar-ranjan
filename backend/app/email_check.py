import difflib
from dataclasses import dataclass

import dns.asyncresolver
import dns.exception
import dns.resolver

KNOWN_PROVIDERS = (
    "gmail.com", "googlemail.com", "yahoo.com", "yahoo.in", "yahoo.co.in", "yahoo.co.uk", "ymail.com",
    "outlook.com", "outlook.in", "hotmail.com", "hotmail.co.uk", "live.com", "live.in", "msn.com",
    "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "zoho.com", "zohomail.in",
    "rediffmail.com", "gmx.com", "gmx.net", "mail.com", "yandex.com", "fastmail.com", "hey.com",
)

DISPOSABLE = frozenset({
    "mailinator.com", "guerrillamail.com", "guerrillamail.info", "sharklasers.com", "grr.la", "10minutemail.com",
    "10minutemail.net", "tempmail.com", "temp-mail.org", "tempmail.net", "tempmailo.com", "tempr.email",
    "yopmail.com", "yopmail.net", "trashmail.com", "trashmail.de", "getnada.com", "nada.email", "dispostable.com",
    "maildrop.cc", "mailnesia.com", "mintemail.com", "throwawaymail.com", "fakeinbox.com", "emailondeck.com",
    "moakt.com", "mohmal.com", "mailcatch.com", "spamgourmet.com", "burnermail.io", "33mail.com",
    "mail.tm", "mail.gw", "inboxkitten.com", "tmail.ws", "tmpmail.org", "tmpmail.net", "emailfake.com",
    "fakemail.net", "spambox.us", "mytemp.email", "luxusmail.org", "dropmail.me", "minuteinbox.com",
    "anonaddy.me", "mailpoof.com", "byom.de", "discard.email", "cuvox.de", "armyspy.com", "dayrep.com",
    "einrot.com", "fleckens.hu", "gustr.com", "jourrapide.com", "rhyta.com", "superrito.com", "teleworm.us",
})


@dataclass(frozen=True)
class EmailCheck:
    ok: bool
    reason: str | None = None
    message: str | None = None
    suggestion: str | None = None


def _domain(email: str) -> str:
    return email.rsplit("@", 1)[-1].strip().lower().rstrip(".")


def suggest_domain(domain: str) -> str | None:
    if domain in KNOWN_PROVIDERS:
        return None
    match = difflib.get_close_matches(domain, KNOWN_PROVIDERS, n=1, cutoff=0.84)
    return match[0] if match else None


async def _accepts_mail(domain: str) -> bool | None:
    resolver = dns.asyncresolver.Resolver()
    resolver.lifetime = 4.0
    try:
        answer = await resolver.resolve(domain, "MX")
        return any(str(record.exchange).rstrip(".") for record in answer)
    except dns.resolver.NXDOMAIN:
        return False
    except dns.resolver.NoAnswer:
        pass
    except (dns.exception.DNSException, OSError):
        return None
    try:
        await resolver.resolve(domain, "A")
        return True
    except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer):
        return False
    except (dns.exception.DNSException, OSError):
        return None


async def check_email(email: str, *, dns_check: bool = True) -> EmailCheck:
    domain = _domain(email)
    local = email.rsplit("@", 1)[0]
    if not local or "." not in domain:
        return EmailCheck(False, "invalid", "Enter a full email address, like name@gmail.com")
    if domain in DISPOSABLE:
        return EmailCheck(False, "disposable", "Temporary inboxes can't be used. Use an email you'll keep")
    close = suggest_domain(domain)
    fixed = f"{local}@{close}" if close else None
    if dns_check and await _accepts_mail(domain) is False:
        message = f"{domain} can't receive email. Did you mean {fixed}?" if fixed else f"{domain} can't receive email. Check the spelling"
        return EmailCheck(False, "no_mail", message, fixed)
    if fixed:
        return EmailCheck(True, "typo", f"Did you mean {fixed}?", fixed)
    return EmailCheck(True)
