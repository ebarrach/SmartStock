"""Calibration helper: consumes actual supplied measurements; never fabricates them."""
import argparse
import csv
import json
import math
from pathlib import Path


def calibrate(measurements):
    """Fits the linear scale relationship from tare and known-mass readings.

    Args:
        measurements: Raw and reference-weight samples supplied to the fitting routine.

    Returns:
        Calibration coefficients for the recorded observations.
    """
    if len(measurements) < 2 or not any(grams == 0 for _, grams in measurements):
        raise ValueError('At least two points, including a zero-mass tare, are required')
    if any(not math.isfinite(raw) or not math.isfinite(grams) or grams < 0 for raw, grams in measurements):
        raise ValueError('Non-finite readings or negative reference mass')
    n = len(measurements)
    x = sum(raw for raw, _ in measurements) / n
    y = sum(grams for _, grams in measurements) / n
    variance = sum((raw - x) ** 2 for raw, _ in measurements)
    if variance == 0:
        raise ValueError('No measurable scale variation')
    scale = sum((raw - x) * (grams - y) for raw, grams in measurements) / variance
    if scale == 0:
        raise ValueError('Reference masses do not vary')
    offset = y - scale * x
    residual = math.sqrt(sum((scale * raw + offset - grams) ** 2 for raw, grams in measurements) / n)
    return dict(gramsPerRaw=scale, offsetGrams=offset, residualRmsGrams=residual, points=n,
                provenance='supplied measurements; physical validation remains the operator responsibility')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('csv', help='Columns raw,grams; include tare at grams=0')
    parser.add_argument('output')
    parser.add_argument('--device-source', required=True,
                        help='Actual MQTT source/client ID of the measured HX711 device')
    args = parser.parse_args()
    if not args.device_source.strip() or len(args.device_source) > 120:
        parser.error('A non-empty device source (at most 120 characters) is required')
    with open(args.csv, newline='', encoding='utf-8') as source:
        points = [(float(row['raw']), float(row['grams'])) for row in csv.DictReader(source)]
    profile = dict(calibrate(points), deviceSource=args.device_source)
    # A measured profile is never silently replaced by another calibration run.
    with Path(args.output).open('x', encoding='utf-8') as destination:
        destination.write(json.dumps(profile, indent=2) + '\n')
