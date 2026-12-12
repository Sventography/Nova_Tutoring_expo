"""Feature permissions returned by Supabase Auth after bearer verification."""


def permits_feature(user, claim):
    """True only when Auth app_metadata carries this claim as boolean true.

    Ask uses nova_ai_eligible. Nothing in signup sets it. A missing claim,
    the string "true", user_metadata, and anonymous sessions do not pass.
    """
    if not isinstance(user, dict) or not user.get("id") or user.get("is_anonymous"):
        return False
    metadata = user.get("app_metadata")
    return isinstance(metadata, dict) and metadata.get(claim) is True
