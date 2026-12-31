import tempfile
import unittest
from pathlib import Path
from PIL import Image

from creative_media import (bits_per_sample, color_pipeline, photo_derivative_paths,
                            profile_for_iso, qc, render_command)


class CreativeMediaTests(unittest.TestCase):
    def test_exiftool_per_channel_bit_depth_is_parsed(self):
        self.assertEqual(bits_per_sample('16 16 16'),[16,16,16])
        self.assertEqual(bits_per_sample('16'),[16])
        with self.assertRaises(ValueError):
            bits_per_sample('invalid')

    def test_natural_profile_selects_noise_pipeline_by_real_iso(self):
        self.assertIn('Low',profile_for_iso(100)[1])
        self.assertIn('Medium',profile_for_iso(800)[1])
        self.assertIn('High',profile_for_iso(2000)[1])
        self.assertIn('Medium',profile_for_iso(None)[1])

    def test_darktable_exports_to_the_directory_that_is_validated(self):
        source=Path('/private/source.ARW')
        output=Path('/private/work/darktable')
        command=render_command('darktable',source,output)
        index=command.index('/usr/bin/darktable-cli')
        self.assertEqual(command[index+2],str(output))

    def test_photo_derivatives_are_isolated_from_existing_dam_thumbnails(self):
        web,thumbnail=photo_derivative_paths('a'*64)
        self.assertEqual(web.parent.name,'Web')
        self.assertEqual(thumbnail.parent.name,'Photos')
        self.assertIn('TBC_CREATIVE_STUDIO',str(web))
        self.assertIn('TBC_CREATIVE_STUDIO',str(thumbnail))
        self.assertNotIn('.tbc-media',str(web))
        self.assertNotIn('.tbc-media',str(thumbnail))

    def test_sdr_bt709_gets_only_a_small_grade(self):
        graph,description,target=color_pipeline(dict(color_transfer='bt709',color_primaries='bt709',
                                                     color_space='bt709',color_range='tv'))
        self.assertIn('eq=contrast=1.02',graph)
        self.assertIn('Rec.709 conservado',description)
        self.assertEqual(target,'bt709')

    def test_hdr_conversion_requires_complete_bt2020_profile(self):
        graph,description,target=color_pipeline(dict(color_transfer='smpte2084',
            color_primaries='bt2020',color_space='bt2020nc',color_range='tv'))
        self.assertIn('tonemap=tonemap=hable',graph)
        self.assertIn('BT.2020/PQ-HLG confirmados',description)
        self.assertEqual(target,'bt709')
        _,unknown,target=color_pipeline(dict(color_transfer='smpte2084',color_primaries=None,
                                               color_space=None,color_range=None))
        self.assertIn('conversión de color omitida',unknown)
        self.assertIsNone(target)

    def test_photo_qc_flags_are_technical_and_require_editorial_review(self):
        with tempfile.TemporaryDirectory() as folder:
            p=Path(folder)/'underexposed.png'
            Image.new('RGB',(800,600),(4,4,4)).save(p)
            result=qc(p,6400)
            self.assertIn('posible_subexposicion',result['flags'])
            self.assertIn('ruido_iso_alto_revision',result['flags'])
            self.assertEqual(result['artisticReview'],'required')


if __name__=='__main__':unittest.main()
