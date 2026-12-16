#!/usr/bin/env python3

import logging
import os
from pathlib import Path
import subprocess
from importlib.metadata import PackageNotFoundError, version as package_version

from dotenv import load_dotenv
from flask import Flask, jsonify, make_response, render_template, request, send_from_directory

from Tiptabs.ForexCache import ForexCache
from Tiptabs.ForexConfig import ForexConfig
from Tiptabs.ForexRefresh import ForexRefresh
from Tiptabs.ForexService import ForexService
from Tiptabs.FrankfurterProvider import FrankfurterProvider
from Tiptabs.Tiptabs import Tiptabs


try:
    APP_VERSION = package_version("tiptabs")
except PackageNotFoundError:
    APP_VERSION = "1.0.0"


def _build_commit():
    configured_commit = os.getenv("APP_COMMIT")
    if configured_commit:
        return configured_commit[:12]
    try:
        result = subprocess.run(
            ["git", "rev-parse", "--short=12", "HEAD"],
            cwd=Path(__file__).resolve().parent.parent,
            check=True,
            capture_output=True,
            text=True,
            timeout=2,
        )
        return result.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return "unknown"


def create_app(forex_service, tiptabs_core=None, rates=None):
    app = Flask(__name__, static_folder="static", static_url_path="/static")
    tiptabs_core = tiptabs_core or Tiptabs("EUR", forex_service=forex_service)
    rates = sorted(rates or _available_currencies(forex_service))
    build_commit = _build_commit()

    @app.get("/health")
    def health():
        return jsonify({"status": "healthy", "service": "Tiptabs"})

    @app.get("/api/build-info")
    def build_info():
        return jsonify({"version": APP_VERSION, "commit": build_commit})

    @app.get("/api/currencies")
    def currencies():
        available = sorted(_available_currencies(forex_service))
        if not available:
            return jsonify({"error": "Rates are not available yet"}), 503
        return jsonify({"currencies": available})

    @app.get("/api/rates")
    def latest_rates():
        base = request.args.get("base", "EUR").upper()
        pairs = forex_service.available_pairs()
        currencies = sorted(_available_currencies(forex_service))
        if not currencies:
            return jsonify({"error": "Rates are not available yet"}), 503
        if base not in currencies:
            return jsonify({"error": "Unsupported currency", "code": base}), 400
        values = {}
        dates = [getattr(rate, "rate_date", None) for rate in forex_service.cache.values()]
        dates = [value for value in dates if value]
        stale = False
        for quote in currencies:
            if quote == base:
                values[quote] = "1"
                continue
            try:
                result = forex_service.get_rate(base, quote)
                values[quote] = str(result.rate)
                stale = stale or (forex_service.freshness_seconds is not None and result.age.total_seconds() > forex_service.freshness_seconds)
            except Exception:
                continue
        if len(values) <= 1:
            return jsonify({"error": "Rates for this base currency are unavailable"}), 503
        return jsonify({"base": base, "rates": values, "date": min(dates) if dates else None, "stale": stale})

    @app.route("/", methods=["GET", "POST", "PUT"])
    def home():
        if request.method == "GET":
            if (Path(app.static_folder) / "index.html").exists():
                return send_from_directory(app.static_folder, "index.html")
            return render_template("app.html", rates=rates)
        if request.method == "POST" and request.form:
            base = str(request.form.get("base_currency", ""))
            if not tiptabs_core.set_base(base)[0]:
                return jsonify({"False": 'ERROR: Chosen base "{0}" is not available.'.format(base)})
            result = tiptabs_core.calculate_total(
                request.form.get("bill_amount"), request.form.get("tip_percentage"),
                request.form.get("converted_currency"),
            )
            return jsonify({str(result[0]): str(result[1])})
        if request.method == "POST":
            return jsonify({"False": "ERROR: Request form was invalid/empty."})
        return "", 200

    @app.errorhandler(404)
    def no_page_found(error):
        return make_response(jsonify({"ERROR": "Not Found."}), 404)

    return app


def _available_currencies(forex_service):
    currencies = set()
    for key in forex_service.available_pairs():
        currencies.update(key.split("/"))
    return currencies


def _configured_currencies(provider_pairs):
    currencies = set()
    for pair in provider_pairs:
        currencies.update(pair.replace("/", "-").split("-"))
    return currencies


def main():
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
    root = Path(__file__).resolve().parent.parent
    load_dotenv(root / ".env")
    config = ForexConfig.from_env()
    cache = ForexCache()
    service = ForexService(cache, freshness_seconds=config.freshness_seconds)
    tiptabs_core = Tiptabs(config.base_currency, forex_service=service)
    provider = FrankfurterProvider(config, cache.put)
    refresh = ForexRefresh(provider, service, config.refresh_seconds)
    refresh.start()
    app = create_app(service, tiptabs_core=tiptabs_core)
    try:
        app.run(host=os.getenv("APP_HOST", "0.0.0.0"), port=int(os.getenv("APP_PORT", "5000")))
    finally:
        refresh.stop()


if __name__ == "__main__":
    main()
