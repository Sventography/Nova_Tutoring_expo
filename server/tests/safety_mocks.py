"""Test helpers so the reply classifier does not consume tutor completions."""
from types import SimpleNamespace


def _head(kwargs) -> str:
    messages = kwargs.get("messages") or []
    if messages and isinstance(messages[0], dict):
        return str(messages[0].get("content") or "")
    return ""


def install_chat(provider, default):
    def create(**kwargs):
        if "ALLOW or BLOCK" in _head(kwargs):
            error = getattr(create, "classifier_error", None)
            if error is not None:
                raise error
            word = getattr(create, "classifier_word", "ALLOW")
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=word))],
                usage=None,
            )
        tutor = create.tutor
        if callable(tutor):
            return tutor(**kwargs)
        return tutor

    create.tutor = default
    provider.chat.completions.create.side_effect = create
    provider.with_options.return_value = provider
    return create


def tutor_calls(provider):
    selected = []
    for call in provider.chat.completions.create.call_args_list:
        if "ALLOW or BLOCK" not in _head(call.kwargs):
            selected.append(call)
    return selected
