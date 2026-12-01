import os, json, datetime, hashlib, random, re
from flask import Blueprint, request, jsonify
bp = Blueprint('brain_teasers', __name__)

CACHE_DIR = os.path.join(os.path.dirname(__file__), 'cache')
os.makedirs(CACHE_DIR, exist_ok=True)

def _norm(s: str) -> str:
    return re.sub(r'[^a-z0-9]+', '', (s or '').strip().lower())

def _cache_path(date_str: str) -> str:
    return os.path.join(CACHE_DIR, f'brainteasers-{date_str}.json')

def _generate(date_str: str):
    bank = [
        {"id":"logic-a","question":"I speak without a mouth and hear without ears. What am I?","answer":"echo","category":"logic","difficulty":"easy"},
        {"id":"math-b","question":"What is the next number in the sequence 1, 1, 2, 3, 5, ?","answer":"8","category":"math","difficulty":"easy"},
        {"id":"word-c","question":"Which word becomes shorter when you add two letters to it?","answer":"short","category":"word","difficulty":"medium"},
        {"id":"lateral-d","question":"A man pushes his car to a hotel and says he’s bankrupt. Why?","answer":"monopoly","category":"lateral","difficulty":"medium"},
        {"id":"logic-e","question":"What has keys but can’t open locks?","answer":"piano","category":"logic","difficulty":"easy"},
        {"id":"pattern-f","question":"What comes next: O T T F F S S ?","answer":"E","category":"pattern","difficulty":"hard"},
        {"id":"math-g","question":"If two’s company and three’s a crowd, what are four and five?","answer":"nine","category":"word","difficulty":"easy"},
        {"id":"logic-h","question":"The more of this there is, the less you see. What is it?","answer":"darkness","category":"logic","difficulty":"easy"},
        {"id":"word-i","question":"What five-letter word in caps reads the same upside down?","answer":"SWIMS","category":"word","difficulty":"medium"},
        {"id":"math-j","question":"A farmer has 17 sheep; all but 9 die. How many are left?","answer":"9","category":"math","difficulty":"easy"},
    ]
    seed = hashlib.sha256((date_str + os.environ.get("BRAINTEASER_SALT","nova-salt")).encode()).hexdigest()
    rng = random.Random(int(seed[:8], 16))
    picks = rng.sample(bank, 5)
    for t in picks:
        t["answer_norm"] = _norm(t["answer"])
    return picks


@bp.route('/api/brainteasers', methods=['GET'])
def get_daily():
    date_str = request.args.get('date') or datetime.date.today().isoformat()
    path = _cache_path(date_str)
    if os.path.exists(path):
        with open(path, 'r') as f:
            teasers = json.load(f)
    else:
        teasers = _generate(date_str)
        with open(path, 'w') as f:
            json.dump(teasers, f)
    safe = [{k:v for k,v in t.items() if k not in ('answer_norm','answer')} for t in teasers]
    return jsonify({'date': date_str, 'teasers': safe})

@bp.route('/api/brainteasers/verify', methods=['POST'])
def verify():
    payload = request.get_json(force=True)
    date_str = payload.get('date') or datetime.date.today().isoformat()
    tid = payload.get('id')
    uans = payload.get('answer','')
    path = _cache_path(date_str)
    if not os.path.exists(path):
        return jsonify({'ok': False, 'reason':'not_ready'}), 400
    with open(path, 'r') as f:
        teasers = json.load(f)
    t = next((x for x in teasers if x.get('id') == tid), None)
    if not t:
        return jsonify({'ok': False, 'reason':'not_found'}), 404
    if _norm(uans) == t.get('answer_norm',''):
        return jsonify({'ok': True, 'match':'exact', 'correct_answer': t.get('answer')})
    return jsonify({'ok': False, 'match': 'none'})

__all__ = ['bp']
