# Khidmat AI — Demand Forecasting Microservice (Starter)

This optional Python service hosts a **scikit-learn** forecasting model behind `POST /predict` so the Node.js backend can route demand forecasts to a dedicated ML runtime.

## Local Run

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --host 0.0.0.0 --port 8080
```

## Connecting to Khidmat AI

1. Deploy this folder to Cloud Run or another container host.
2. Set `ML_SERVICE_URL` in your server environment (for example `https://khidmat-ml-xxxx.run.app`).
3. Do not commit secrets or private datasets into this repository.

When `ML_SERVICE_URL` is unset or unreachable, `/api/intelligence/forecast` transparently uses a weighted moving-average baseline (`method: "baseline_moving_average"`).
