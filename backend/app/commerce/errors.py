HTTP_STATUS = {
    "not_found": 404,
    "invalid_quantity": 422,
    "invalid_city": 422,
    "email_taken": 409,
    "different_restaurant": 409,
    "empty_cart": 409,
    "cart_blocked": 409,
    "restaurant_closed": 409,
    "confirmation_invalid": 409,
    "high_value_ack_required": 409,
    "not_cancellable": 409,
}


class CommerceError(Exception):
    def __init__(self, code: str, message: str, details: dict | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details or {}

    @property
    def http_status(self) -> int:
        return HTTP_STATUS.get(self.code, 400)

    def to_dict(self) -> dict:
        return {"error": self.code, "message": self.message, **({"details": self.details} if self.details else {})}


def not_found(what: str) -> CommerceError:
    return CommerceError("not_found", f"{what} not found")
