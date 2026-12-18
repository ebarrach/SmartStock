import json
import os
import unittest
from pathlib import Path
from urllib.request import urlopen
from jsonschema import Draft202012Validator, FormatChecker
from openapi_spec_validator import validate

ROOT = Path(__file__).resolve().parents[1] / 'shared' / 'api'


class ContractTests(unittest.TestCase):
    def setUp(self):
        """Loads the shared OpenAPI document for each contract test."""
        self.spec = json.loads((ROOT / 'openapi.yaml').read_text(encoding='utf-8'))

    def validator(self, name):
        """Builds a JSON Schema validator for a named OpenAPI component.

        Args:
            name (str): Name of the schema in the shared contract.

        Returns:
            Draft202012Validator: Validator resolving the component definition.
        """
        return Draft202012Validator({'$ref': '#/components/schemas/' + name,
                                     'components': self.spec['components']}, format_checker=FormatChecker())

    def test_schema_and_mobile_example(self):
        """Verifies the OpenAPI schemas and the mobile snapshot fixture."""
        validate(self.spec)
        self.assertEqual(self.spec['openapi'], '3.1.0')
        for schema in self.spec['components']['schemas'].values():
            Draft202012Validator.check_schema(schema)
        snapshot = json.loads((ROOT / 'examples/snapshot.json').read_text(encoding='utf-8'))
        self.validator('Snapshot').validate(snapshot)
        self.assertEqual({b['location'] for b in snapshot['batches']}, {'cabinet', 'bag'})

    @unittest.skipUnless(os.environ.get('SMARTSTOCK_API_URL'), 'Requires running real Scala API')
    def test_live_agent_matches_shared_mobile_contract(self):
        """Validates a live Scala snapshot against the mobile contract."""
        with urlopen(os.environ['SMARTSTOCK_API_URL'] + '/api/v1/snapshot', timeout=5) as response:
            self.validator('Snapshot').validate(json.load(response))

    def test_demo_reports_catalog_and_snapshot_match_contract(self):
        """Checks the bundled demo snapshots, catalogs and reports against their schemas."""
        fixtures = ROOT / 'examples'
        self.validator('Snapshot').validate(json.loads((fixtures / 'demo-snapshot.json').read_text(encoding='utf-8')))
        self.validator('Catalog').validate(json.loads((fixtures / 'demo-catalog.json').read_text(encoding='utf-8')))
        reports = json.loads((fixtures / 'demo-analytics.json').read_text(encoding='utf-8'))
        for report in reports.values():
            self.validator('AnalysisReport').validate(report)
        self.assertTrue(any(p['suggestion']['quantity'] > 0 for p in reports['6']['products']))
        self.assertTrue(any(p['suggestion']['quantity'] == 0 for p in reports['6']['products']))
        self.assertTrue(any(d['mean'] is None and d['count'] == 0 for d in reports['6']['sensors']))

    @unittest.skipUnless(os.environ.get('SMARTSTOCK_API_URL'), 'Requires running real Scala API')
    def test_live_catalog_and_analytics(self):
        """Validates the live catalog and analytics reports against the shared schemas."""
        for route, schema in [('catalog', 'Catalog'), ('analytics?months=6', 'AnalysisReport')]:
            with urlopen(os.environ['SMARTSTOCK_API_URL'] + '/api/v1/' + route, timeout=10) as response:
                self.validator(schema).validate(json.load(response))


if __name__ == '__main__':
    unittest.main()
