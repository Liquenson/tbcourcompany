import tempfile
import unittest
from pathlib import Path
from PIL import Image

from watermark import load_policy, overlay, resolve_font, select_font


class WatermarkPolicyTests(unittest.TestCase):
    def test_official_profile_values_and_verified_font_are_exact(self):
        profile = load_policy()
        self.assertEqual(profile['profileId'], 'tbc-watermark-v2')
        self.assertEqual(profile['text'], '© TBC Our Company')
        self.assertEqual(profile['font'], {
            'family': 'Inter', 'style': 'Light', 'weight': 300,
            'source': 'https://github.com/rsms/inter/releases/tag/v4.1',
            'licenseStatus': 'verified',
            'sha256': '164414f0aacbe98a7e64addc43f7b3bfd2e32f7b90e101feeab227f14c371bda',
            'assetPath': 'scripts/plug/assets/Inter-Light.ttf',
            'licenseFile': 'docs/licenses/Inter-OFL-1.1.txt',
            'licenseSha256': '262481e844521b326f5ecd053e59b98c8b2da78c8ee1bdbb6e8174305e54935a',
        })
        self.assertEqual(profile['color'], '#EEE9E1')
        self.assertEqual(profile['opacity'], 0.65)
        self.assertEqual(profile['horizontalMargin'], 0.025)
        self.assertEqual(profile['verticalMargin'], 0.025)
        self.assertEqual(profile['position'], 'bottom-right')
        self.assertTrue(profile['enabled'])
        self.assertIsNone(profile['blockedReason'])

    def test_font_resolution_accepts_only_exact_family_and_light_style(self):
        with tempfile.TemporaryDirectory() as folder:
            font = Path(folder) / 'Inter-Light.ttf'
            font.write_bytes(b'font fixture')
            self.assertIsNone(select_font([
                f'Noto Sans\tLight\t{font}\n',
                f'Inter\tRegular\t{font}\n',
            ]))
            self.assertEqual(select_font([f'Inter,Inter Light\tLight,Regular\t{font}\n']), font)

    def test_real_environment_resolves_the_pinned_inter_light_file(self):
        font = resolve_font(load_policy())
        self.assertEqual(font.name, 'Inter-Light.ttf')
        from PIL import ImageFont
        face = ImageFont.truetype(str(font), 40)
        self.assertEqual(face.getname(), ('Inter', 'Light'))

    def test_overlay_uses_exact_text_alpha_and_safe_bottom_right_margins(self):
        profile = load_policy()
        dark = overlay(800, 600, profile['text'], background=Image.new('RGB', (800, 600), '#171411'))
        bounds = dark.getchannel('A').getbbox()
        self.assertIsNotNone(bounds)
        self.assertEqual(bounds[2], 780)
        self.assertEqual(bounds[3], 585)
        self.assertGreaterEqual(dark.getchannel('A').getextrema()[1], 164)
        self.assertLessEqual(dark.getchannel('A').getextrema()[1], 166)
        light = overlay(800, 600, profile['text'], background=Image.new('RGB', (800, 600), '#EEE9E1'))
        self.assertGreater(light.getchannel('A').getextrema()[1], 0)
        self.assertEqual(profile['text'], '© TBC Our Company')


if __name__ == '__main__':
    unittest.main()
