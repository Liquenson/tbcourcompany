import tempfile
import unittest
from pathlib import Path

from operations import evaluate_pressure, temperatures


class PressureGuard(unittest.TestCase):
    def base(self, **overrides):
        value = dict(ram=2171, swap=4095, total=4095, disk=282292,
                     temp=60, psiMemSome=0.27, psiMemFull=0.19,
                     swapInMiBs=0, swapOutMiBs=0)
        value.update(overrides)
        return value

    def test_historical_swap_occupancy_clears_after_active_pressure_ends(self):
        self.assertEqual(evaluate_pressure(self.base(), 'swap'), '')

    def test_active_swap_io_still_suspends_work(self):
        self.assertIn('swap', evaluate_pressure(self.base(swapInMiBs=2.1), 'swap'))

    def test_memory_psi_still_suspends_work(self):
        self.assertIn('PSI memoria', evaluate_pressure(
            self.base(psiMemSome=2.1, psiMemFull=0.21), 'PSI memoria, swap'))

    def test_low_available_memory_still_suspends_work(self):
        self.assertIn('RAM', evaluate_pressure(self.base(ram=1499), 'swap'))

    def test_temperature_uses_hottest_kernel_and_hwmon_sensor(self):
        with tempfile.TemporaryDirectory() as root:
            base = Path(root)
            (base/'thermal').mkdir(); (base/'hwmon').mkdir()
            (base/'thermal'/'thermal_zone0').mkdir()
            (base/'thermal'/'thermal_zone0'/'temp').write_text('65000')
            (base/'hwmon'/'hwmon0').mkdir()
            (base/'hwmon'/'hwmon0'/'temp1_input').write_text('89000')
            (base/'hwmon'/'hwmon0'/'temp2_input').write_text('bad')
            self.assertEqual(temperatures(base/'thermal',base/'hwmon'),[65,89])


if __name__ == '__main__':
    unittest.main()
