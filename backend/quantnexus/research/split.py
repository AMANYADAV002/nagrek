"""Chronological train, validation, and test splits.

Nothing here shuffles. A walk-forward fold scores candidates on its train
slice only. The test slice is stored and is not passed to the score function.
A sample that cannot fill the requested windows is INCONCLUSIVE.
"""

from dataclasses import dataclass
from typing import Callable, Sequence

from quantnexus.mathlib.money import D


@dataclass(frozen=True)
class ChronologicalSplit:
    train: tuple
    validation: tuple
    test: tuple
    status: str


@dataclass(frozen=True)
class WalkForwardFold:
    train: tuple
    test: tuple
    chosen: object


@dataclass(frozen=True)
class WalkForwardResult:
    folds: tuple[WalkForwardFold, ...]
    status: str
    profit_claim: bool


def chronological_split(
    items: Sequence,
    train_size: int,
    validation_size: int,
    min_test: int = 1,
) -> ChronologicalSplit:
    """Train, then validation, then test, in the order given."""

    _positive_size(train_size, "train_size")
    _positive_size(validation_size, "validation_size")
    _positive_size(min_test, "min_test")
    material = tuple(items)
    if len(material) < train_size + validation_size + min_test:
        return ChronologicalSplit((), (), (), "INCONCLUSIVE")
    train = material[:train_size]
    validation = material[train_size : train_size + validation_size]
    test = material[train_size + validation_size :]
    return ChronologicalSplit(train, validation, test, "complete")


def walk_forward(
    items: Sequence,
    train_size: int,
    test_size: int,
    step: int,
    candidates: Sequence,
    score_fn: Callable,
) -> WalkForwardResult:
    """Choose each fold's parameter from that fold's train slice only.

    score_fn(train, candidate) is never given the test slice. profit_claim is
    always false. Too small a sample returns INCONCLUSIVE and does not score.
    """

    _positive_size(train_size, "train_size")
    _positive_size(test_size, "test_size")
    _positive_size(step, "step")
    material = tuple(items)
    choices = tuple(candidates)
    if not choices or len(material) < train_size + test_size:
        return WalkForwardResult((), "INCONCLUSIVE", False)

    folds: list[WalkForwardFold] = []
    start = 0
    while start + train_size + test_size <= len(material):
        train = material[start : start + train_size]
        test = material[start + train_size : start + train_size + test_size]
        chosen = _choose(train, choices, score_fn)
        folds.append(WalkForwardFold(train, test, chosen))
        start += step
    if not folds:
        return WalkForwardResult((), "INCONCLUSIVE", False)
    return WalkForwardResult(tuple(folds), "complete", False)


def _choose(train: tuple, candidates: tuple, score_fn: Callable):
    best = None
    best_score = None
    for candidate in candidates:
        score = D(score_fn(train, candidate))
        if best_score is None or score > best_score:
            best = candidate
            best_score = score
    return best


def _positive_size(value: int, name: str) -> None:
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise ValueError(f"{name} must be a positive integer")
