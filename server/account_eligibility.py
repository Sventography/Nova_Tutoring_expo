"""Feature permissions returned by Supabase Auth after bearer verification."""


def permits_feature(user, claim):
    if not isinstance(user, dict) or not user.get("id") or user.get("is_anonymous"):
        return False
    metadata = user.get("app_metadata")
    return isinstance(metadata, dict) and metadata.get(claim) is True
