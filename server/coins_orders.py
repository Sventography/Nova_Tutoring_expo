from flask import Blueprint, jsonify

coins_bp = Blueprint("coins", __name__)


@coins_bp.post("/orders/coins/place")
def place_coin_order():
    return jsonify(ok=False, error="Use the current Nova Shop for orders."), 410
