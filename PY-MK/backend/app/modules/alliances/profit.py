"""Cálculo de reparto expresado exclusivamente en unidades monetarias menores."""

from collections import Counter
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

Minor = Annotated[int, Field(strict=True, ge=0, le=1_000_000_000_000)]
PartnerId = Annotated[int, Field(strict=True, gt=0)]


class Share(BaseModel):
    partner_id: PartnerId
    contribution_minor: Minor = 0
    basis_points: Annotated[int, Field(strict=True, ge=0, le=10_000)] = 0


class Cost(BaseModel):
    reference: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    partner_id: PartnerId
    amount_minor: Minor


class Agreement(BaseModel):
    period: str = Field(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$")
    currency: Literal["PEN", "USD"]
    rule: Literal["percent", "contributions"]
    income_minor: Minor
    shares: list[Share] = Field(min_length=1, max_length=100)
    costs: list[Cost] = Field(default_factory=list, max_length=1000)

    @model_validator(mode="after")
    def validate_terms(self):
        partners = {share.partner_id for share in self.shares}
        references = {cost.reference.casefold() for cost in self.costs}
        if len(partners) != len(self.shares) or len(references) != len(self.costs):
            raise ValueError("Hay aliados o referencias de costo duplicados")
        if any(cost.partner_id not in partners for cost in self.costs):
            raise ValueError("Cada costo debe pertenecer a un aliado del acuerdo")
        points = sum(share.basis_points for share in self.shares)
        if self.rule == "percent" and points != 10_000:
            raise ValueError("Los porcentajes deben sumar 100 %")
        if self.rule == "contributions" and (points or not any(s.contribution_minor for s in self.shares)):
            raise ValueError("El reparto proporcional requiere aportes positivos y cero puntos porcentuales")
        self.shares.sort(key=lambda share: share.partner_id)
        self.costs.sort(key=lambda cost: cost.reference.casefold())
        return self


def calculate(agreement: Agreement):
    costs = Counter()
    for cost in agreement.costs:
        costs[cost.partner_id] += cost.amount_minor
    net = agreement.income_minor - costs.total()
    distributable = max(net, 0)
    weights = [
        share.basis_points if agreement.rule == "percent" else share.contribution_minor
        for share in agreement.shares
    ]
    total = sum(weights)
    quotients = [divmod(distributable * weight, total) for weight in weights]
    missing = distributable - sum(quotient for quotient, _ in quotients)
    by_remainder = sorted(
        range(len(weights)),
        key=lambda index: (-quotients[index][1], agreement.shares[index].partner_id),
    )
    extra_cent = set(by_remainder[:missing])
    return {
        "net_minor": net,
        "allocations": [
            {
                "partner_id": share.partner_id,
                "contribution_minor": share.contribution_minor,
                "cost_minor": costs[share.partner_id],
                "payout_minor": quotients[index][0] + int(index in extra_cent),
            }
            for index, share in enumerate(agreement.shares)
        ],
    }
