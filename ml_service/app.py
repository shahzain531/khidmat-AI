"""KHIDMAT AI - Optional Python/scikit-learn Demand Forecasting Microservice.

Deploy externally (e.g. Cloud Run) and set ML_SERVICE_URL on the Node.js backend.
Until ML_SERVICE_URL is configured, the Express backend falls back transparently
to a statistical weighted moving-average baseline.
"""

from typing import List, Literal
import numpy as np
from fastapi import FastAPI
from pydantic import BaseModel, Field
from sklearn.linear_model import Ridge

app = FastAPI(title="Khidmat AI ML Forecasting Service", version="1.0.0")


class ForecastInput(BaseModel):
    district: str
    category: str
    historicalCounts: List[float] = Field(min_length=1, max_length=52)
    horizonPeriods: int = Field(default=4, ge=1, le=12)
    periodUnit: Literal["week", "month"] = "week"


class ForecastPoint(BaseModel):
    periodLabel: str
    predictedDemand: int
    confidence: int


class ForecastOutput(BaseModel):
    predictions: List[ForecastPoint]
    modelVersion: str


@app.get("/health")
def health():
    return {"status": "ok", "service": "khidmat-ml-forecast"}


@app.post("/predict", response_model=ForecastOutput)
def predict(payload: ForecastInput):
    values = np.array(payload.historicalCounts, dtype=float)
    n = len(values)
    prefix = "Month" if payload.periodUnit == "month" else "Week"

    if n < 3:
        mean_val = max(0, int(round(float(values.mean()))))
        points = [
            ForecastPoint(
                periodLabel=f"{prefix} +{i + 1}",
                predictedDemand=mean_val,
                confidence=max(25, 45 - i * 4),
            )
            for i in range(payload.horizonPeriods)
        ]
        return ForecastOutput(predictions=points, modelVersion="ridge-min-history-1.0")

    X = np.arange(n).reshape(-1, 1)
    model = Ridge(alpha=1.5)
    model.fit(X, values)

    residuals = values - model.predict(X)
    rmse = float(np.sqrt(np.mean(residuals ** 2)))
    scale = max(1.0, float(values.mean()))
    base_conf = int(max(30, min(92, round(90 - (rmse / scale) * 45))))

    points: List[ForecastPoint] = []
    for i in range(payload.horizonPeriods):
        future_x = np.array([[n + i]])
        raw_pred = float(model.predict(future_x)[0])
        points.append(
            ForecastPoint(
                periodLabel=f"{prefix} +{i + 1}",
                predictedDemand=max(0, int(round(raw_pred))),
                confidence=max(25, base_conf - i * 4),
            )
        )

    return ForecastOutput(predictions=points, modelVersion="sklearn-ridge-1.0")
