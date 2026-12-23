"""Authenticated Daily Quests: no client totals, progress or reward amounts."""
import os
import json
import re
import requests
from flask import jsonify, request
from wallet_routes import uuid_string



def quest_public(data):
    if not isinstance(data, dict) or data.get('status') not in ('status', 'applied', 'duplicate', 'incomplete'):
        raise ValueError('Invalid quest result')
    from datetime import date
    date.fromisoformat(data['dateKey'])
    for field in ('coins_awarded', 'balance', 'bonusRewardCoins'):
        if type(data.get(field)) is not int or not 0 <= data[field] <= 9007199254740991:
            raise ValueError('Invalid quest amount')
    if data['status'] != 'applied' and data['coins_awarded'] != 0:
        raise ValueError('Replay cannot award coins')
    if type(data.get('bonusClaimed')) is not bool:
        raise ValueError('Invalid bonus claim')
    quests = data.get('quests')
    if not isinstance(quests, list) or len(quests) != 3:
        raise ValueError('Invalid quests')
    public = []
    for quest in quests:
        if not isinstance(quest, dict): raise ValueError('Invalid quest')
        for field in ('target', 'rewardCoins', 'progress'):
            if type(quest.get(field)) is not int or quest[field] < 0: raise ValueError('Invalid quest progress')
        if not 1 <= quest['target'] <= 20 or not 0 <= quest['progress'] <= quest['target'] or quest['rewardCoins'] > 100:
            raise ValueError('Invalid quest bounds')
        if type(quest.get('claimed')) is not bool: raise ValueError('Invalid claim state')
        public.append({field: quest[field] for field in ('id', 'target', 'rewardCoins', 'progress', 'claimed')})
    if {q['id'] for q in public} != {'complete_quiz', 'quiz_correct_10', 'quiz_score_80'}:
        raise ValueError('Invalid quest IDs')
    public_result = {**{field: data[field] for field in ('status', 'dateKey', 'coins_awarded', 'balance', 'bonusClaimed', 'bonusRewardCoins')}, 'quests': public}
    if type(data.get('debt_paid')) is int and data['debt_paid'] >= 0:
        public_result['debt_paid'] = data['debt_paid']
    return public_result


def register_daily_quest_routes(app, *, supabase_url, extract_bearer_token,
                                verify_access_token, headers_for_service):
    @app.post('/api/wallet/daily-quests')
    def daily_quests():
        def reply(value, code=200):
            response = jsonify(value)
            response.headers['Cache-Control'] = 'no-store, private'
            return response, code
        target = (supabase_url or '').rstrip('/')
        allowed = os.getenv('NOVA_WALLET_SUPABASE_URL', 'https://gouhhltupxaycuysdtrw.supabase.co').rstrip('/')
        if target != allowed or not re.fullmatch(r'https://[a-z0-9]{20}\.supabase\.co', target) or os.getenv('NOVA_DAILY_QUESTS_ENABLED', '').lower() != 'true':
            return reply({'status': 'closed'}, 503)
        if not request.is_json or (request.content_length or 0) > 256:
            return reply({'status': 'invalid'}, 400)
        raw = request.stream.read(257)
        if len(raw) > 256: return reply({'status': 'invalid'}, 413)
        try: body = json.loads(raw)
        except (ValueError, TypeError): return reply({'status': 'invalid'}, 400)
        if not isinstance(body, dict) or set(body) - {'claim'} or ('claim' in body and body['claim'] not in ('complete_quiz', 'quiz_correct_10', 'quiz_score_80', 'bonus')):
            return reply({'status': 'invalid'}, 400)
        try:
            token = extract_bearer_token()
            user = verify_access_token(token) if token else None
            if not isinstance(user, dict) or user.get('is_anonymous') is True:
                return reply({'status': 'unauthorized'}, 401)
            owner = uuid_string(user.get('id'))
        except (ValueError, TypeError):
            return reply({'status': 'unauthorized'}, 401)
        except (requests.RequestException, RuntimeError):
            return reply({'status': 'unavailable'}, 503)
        try:
            headers = headers_for_service({'Content-Type': 'application/json'})
            if not headers: return reply({'status': 'unavailable'}, 503)
            response = requests.post(supabase_url.rstrip('/') + '/rest/v1/rpc/nova_daily_quests',
                headers=headers,
                json={'p_user_id': owner, 'p_claim': body.get('claim')}, timeout=(3, 8), allow_redirects=False)
            if response.status_code != 200:
                return reply({'status': 'unavailable'}, 503)
            return reply(quest_public(response.json()))
        except (requests.RequestException, ValueError, TypeError, KeyError):
            app.logger.warning('Daily Quest service unavailable')
            return reply({'status': 'unavailable'}, 503)
