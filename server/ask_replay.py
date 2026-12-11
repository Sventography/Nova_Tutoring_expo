"""Durable, account-scoped at-most-once execution. No process-local lock or reclaim lease."""
import hashlib
import json
from uuid import UUID, uuid4

import requests
from flask import g, jsonify, make_response, request


class AskReplay:
    def __init__(self, privacy, config, parse_voice):
        self.privacy = privacy
        self.config = config
        self.parse_voice = parse_voice

    def rpc(self, name, payload):
        origin, key = self.config()
        if not origin or not key:
            raise RuntimeError("Replay storage unavailable")
        response = requests.post(origin.rstrip('/') + '/rest/v1/rpc/' + name,
            headers={'Authorization': 'Bearer ' + key, 'apikey': key, 'Content-Type': 'application/json'},
            json=payload, timeout=10)
        response.raise_for_status()
        result = response.json()
        if not isinstance(result, (dict, bool)):
            raise ValueError("Invalid replay receipt")
        return result

    @staticmethod
    def reply(turn, state, body=None, status=None, replayed=True):
        states = {
            'new': (200, 'ASK_TURN_NEW', 'Ready for a new Ask turn.'),
            'processing': (202, 'ASK_TURN_PENDING', 'The original request is still pending. Retry will check that request without sending it again or using another question.'),
            'expired': (410, 'ASK_TURN_EXPIRED', 'This request can no longer be recovered. It will not be sent again or use another question.'),
            'revoked': (403, 'AI_CONSENT_REQUIRED', 'Permission or tutoring history changed. This request cannot be replayed.'),
            'conflict': (409, 'ASK_TURN_CONFLICT', 'This request key belongs to a different question. Nothing was sent.'),
            'unavailable': (503, 'ASK_REPLAY_UNAVAILABLE', 'The original request could not be verified. Retry will only check it; it will not send another question.'),
        }
        if state == 'complete' and isinstance(body, dict) and isinstance(status, int):
            content = dict(body)
        else:
            status, code, error = states.get(state, states['unavailable'])
            content = {'ok': False, 'code': code, 'error': error}
        content['ask_replay'] = {'version': 1, 'turn_id': turn, 'state': state, 'replayed': replayed}
        response = make_response(jsonify(content), status)
        response.headers['Cache-Control'] = 'private, no-store'
        response.headers['Vary'] = 'Authorization'
        if state == 'processing':
            response.headers['Retry-After'] = '2'
        return response

    def identity(self, raw_turn, stage):
        owner, failure = self.privacy.permitted_account()
        if failure:
            return None, failure
        try:
            turn = str(UUID(raw_turn))
            if stage not in ('ask', 'transcribe', 'voice'):
                raise ValueError()
        except (ValueError, TypeError, AttributeError):
            return None, (jsonify(ok=False, code='INVALID_ASK_TURN'), 400)
        return {'p_owner': owner, 'p_revision': g.ask_memory_revision, 'p_turn': turn, 'p_stage': stage}, None

    def status(self, turn, stage):
        identity, failure = self.identity(turn, stage)
        if failure:
            return failure
        try:
            receipt = self.rpc('nova_ask_replay_read', identity)
            return self.reply(identity['p_turn'], receipt.get('state'), receipt.get('result'), receipt.get('status'))
        except Exception:
            return self.reply(identity['p_turn'], 'unavailable')

    def run(self, stage, callback):
        raw_turn = request.headers.get('X-Nova-Ask-Turn')
        if raw_turn is None:
            return callback()  # Backward compatible old binaries, not replay-safe.
        identity, failure = self.identity(raw_turn, stage)
        if failure:
            return failure
        turn = identity['p_turn']
        if stage == 'ask':
            if not request.is_json or (request.content_length or 0) > 160_000:
                return jsonify(ok=False, code='INVALID_ASK_REQUEST'), 400
            raw = request.stream.read(160_001)
            if len(raw) > 160_000:
                return jsonify(ok=False, code='INVALID_ASK_REQUEST'), 413
            g.ask_replay_raw_body = raw
            # Bind exactly what the original core validates. No prompt is stored in the receipt.
            fingerprint = hashlib.sha256(raw).hexdigest()
        else:
            upload, failure = self.parse_voice(request)
            if failure:
                body, status = failure
                return jsonify(body), status
            g.ask_replay_voice = upload
            canonical = json.dumps([stage, upload.personality, upload.archive_client_managed, upload.content_type], separators=(',', ':')).encode()
            fingerprint = hashlib.sha256(canonical + b'\0' + upload.payload).hexdigest()
        executor = str(uuid4())
        try:
            receipt = self.rpc('nova_ask_replay_claim', dict(identity, p_fingerprint=fingerprint, p_executor=executor))
        except Exception:
            # A lost claim acknowledgement is ambiguous: never execute speculatively.
            return self.reply(turn, 'unavailable')
        if receipt.get('state') != 'acquired':
            return self.reply(turn, receipt.get('state'), receipt.get('result'), receipt.get('status'))
        g.ask_replay_keyed = True
        try:
            response = make_response(callback())
            body = response.get_json()
            if not isinstance(body, dict):
                raise ValueError('Invalid Ask result')
            # Core checks consent before every provider call; check it again before
            # returning a cached answer. SQL locks/revision checks close clear races.
            owner, failure = self.privacy.permitted_account()
            if failure or owner != identity['p_owner']:
                return failure or self.reply(turn, 'revoked')
            saved = self.rpc('nova_ask_replay_complete', dict(identity, p_executor=executor,
                p_status=response.status_code, p_result=body))
            if saved is not True:
                return self.reply(turn, 'revoked')
            return self.reply(turn, 'complete', body, response.status_code, replayed=False)
        except Exception:
            # Includes process/result-persistence uncertainty. Never reopen a claim.
            return self.reply(turn, 'unavailable')
