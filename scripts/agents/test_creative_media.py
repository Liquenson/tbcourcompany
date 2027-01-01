import tempfile
import unittest
from pathlib import Path
import hashlib
import os
from unittest.mock import patch
from PIL import Image

from creative_media import (bits_per_sample, color_pipeline, copy_private_derivative,
                            photo_derivative_paths, profile_for_iso, qc, render_command,
                            orientation_ops, signature_spec, signature_target, watermark_one)


class CreativeMediaTests(unittest.TestCase):
    def test_sony_look_approximations_are_bounded_and_distinct(self):
        from sony_looks import LOOKS, DEFAULT, style
        self.assertEqual(DEFAULT,'ST')
        self.assertEqual(set(LOOKS),{'ST','PT','NT','VV','VV2','FL','IN','SH','BW','SE'})
        image=Image.new('RGB',(1400,800),(120,80,40))
        previews={key:style(image,key) for key in LOOKS}
        self.assertTrue(all(max(item.size)<=960 for item in previews.values()))
        self.assertEqual(previews['ST'].getpixel((20,20)),(120,80,40))
        self.assertNotEqual(previews['BW'].getpixel((20,20)),previews['SE'].getpixel((20,20)))
        self.assertNotEqual(previews['ST'].getpixel((20,20)),previews['VV'].getpixel((20,20)))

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

    def test_dam_candidate_copy_is_private_and_never_overwrites_existing_asset(self):
        import hashlib, os, stat
        with tempfile.TemporaryDirectory() as folder:
            source=Path(folder)/'studio.webp';target=Path(folder)/'dam.webp'
            source.write_bytes(b'creative candidate');os.chmod(source,0o600)
            source_hash=hashlib.sha256(source.read_bytes()).hexdigest()
            self.assertTrue(copy_private_derivative(source,target,source_hash))
            self.assertEqual(target.read_bytes(),source.read_bytes())
            self.assertEqual(stat.S_IMODE(target.stat().st_mode),0o600)
            source.write_bytes(b'new creative candidate')
            os.chmod(source,0o600)
            changed_hash=hashlib.sha256(source.read_bytes()).hexdigest()
            self.assertFalse(copy_private_derivative(source,target,changed_hash))
            self.assertEqual(target.read_bytes(),b'creative candidate')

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

    def test_signature_candidates_are_named_separately_and_carry_reviewable_parameters(self):
        sha='a'*64
        photo={'sourceSha256':sha}
        video={'sourceSha256':sha,'videoCodec':'h264'}
        self.assertEqual(signature_target(photo).name,sha+'.signature.webp')
        self.assertEqual(signature_target(video).name,sha+'.signature.mp4')
        spec=signature_spec()
        self.assertEqual(spec['name'],'Cheo Smoke Signature Look')
        self.assertIn('16-bit TIFF master',spec['photo'])
        self.assertIn('cool shadows/warm highlights',spec['video'])

    def test_embedded_camera_reference_uses_raw_orientation(self):
        self.assertEqual(orientation_ops(8),['-rotate','270'])
        self.assertEqual(orientation_ops(6),['-rotate','90'])
        self.assertEqual(orientation_ops(1),[])

    def test_watermarked_private_candidate_is_idempotent_and_does_not_change_review_state(self):
        import creative_media as module
        from watermark import load_policy
        original=module.STUDIO;original_manifest=module.WATERMARK_MANIFEST
        try:
            with tempfile.TemporaryDirectory() as folder:
                root=Path(folder);module.STUDIO=root;module.WATERMARK_MANIFEST=root/'Reports/watermarked-manifest-v2.json'
                for name in ('Edited/Photos','Working','Reports','Watermarked','Watermarked/Photos','Watermarked/Videos'):
                    path=root/name;path.mkdir(parents=True,mode=0o700,exist_ok=True);os.chmod(path,0o700)
                sha='b'*64;source=root/'Edited/Photos'/f'{sha}.webp'
                Image.new('RGB',(640,480),'#554433').save(source,format='WEBP');os.chmod(source,0o600)
                source_hash=hashlib.sha256(source.read_bytes()).hexdigest()
                item={'sourceSha256':sha,'editPath':str(source),'editSha256':source_hash,
                      'width':640,'height':480,'rights':'pending','editorial':'pending',
                      'publishable':False}
                profile=load_policy();manifest={'schema':2,'profileId':profile['profileId'],'text':profile['text'],'items':{}}
                with patch('creative_media.shutil.disk_usage',return_value=type('Usage',(),{
                    'total':30*1024**3,'used':1*1024**3,'free':29*1024**3})()):
                    self.assertTrue(watermark_one(sha,item,'natural',manifest,manifest['text']))
                target=module.watermark_target(sha,'natural',False)
                output_hash=module.hash_file(target)
                row=manifest['items'][f'{sha}:natural']
                self.assertEqual(row['profileId'],profile['profileId'])
                self.assertEqual(row['fontSha256'],profile['font']['sha256'])
                self.assertEqual(row['text'],'© TBC Our Company')
                self.assertFalse(row['published'])
                self.assertFalse(watermark_one(sha,item,'natural',manifest,manifest['text']))
                self.assertEqual(module.hash_file(target),output_hash)
                self.assertEqual(hashlib.sha256(source.read_bytes()).hexdigest(),source_hash)
                self.assertEqual(item['rights'],'pending');self.assertEqual(item['editorial'],'pending')
        finally:module.STUDIO=original;module.WATERMARK_MANIFEST=original_manifest

    def test_video_watermark_candidate_is_h264_aac_and_decodes(self):
        import creative_media as module
        from watermark import load_policy
        original=module.STUDIO;original_manifest=module.WATERMARK_MANIFEST
        try:
            with tempfile.TemporaryDirectory() as folder:
                root=Path(folder);module.STUDIO=root;module.WATERMARK_MANIFEST=root/'Reports/watermarked-manifest-v2.json'
                for name in ('Edited/Videos','Working','Reports','Watermarked','Watermarked/Photos','Watermarked/Videos'):
                    path=root/name;path.mkdir(parents=True,mode=0o700,exist_ok=True);os.chmod(path,0o700)
                sha='c'*64;source=root/'Edited/Videos'/f'{sha}.mp4'
                import subprocess
                subprocess.run(['/usr/bin/ffmpeg','-nostdin','-v','error','-f','lavfi','-i',
                    'color=c=0x5a4a3a:s=640x480:r=25:d=1','-f','lavfi','-i',
                    'sine=frequency=440:sample_rate=48000:duration=1','-map','0:v:0','-map','1:a:0',
                    '-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-c:a','aac','-b:a','96k',
                    '-shortest','-y',str(source)],check=True,timeout=60)
                os.chmod(source,0o600);source_hash=hashlib.sha256(source.read_bytes()).hexdigest()
                item={'sourceSha256':sha,'editPath':str(source),'editSha256':source_hash,
                      'videoCodec':'h264','width':640,'height':480,'rights':'pending',
                      'editorial':'pending','publishable':False}
                profile=load_policy();manifest={'schema':2,'profileId':profile['profileId'],'text':profile['text'],'items':{}}
                with patch('creative_media.shutil.disk_usage',return_value=type('Usage',(),{
                    'total':30*1024**3,'used':1*1024**3,'free':29*1024**3})()):
                    self.assertTrue(watermark_one(sha,item,'natural',manifest,manifest['text']))
                target=module.watermark_target(sha,'natural',True)
                self.assertTrue(target.is_file())
                self.assertEqual(manifest['items'][f'{sha}:natural']['fontSha256'],profile['font']['sha256'])
                self.assertEqual(manifest['items'][f'{sha}:natural']['text'],'© TBC Our Company')
                self.assertFalse(manifest['items'][f'{sha}:natural']['published'])
                self.assertFalse(watermark_one(sha,item,'natural',manifest,manifest['text']))
                self.assertEqual(module.hash_file(source),source_hash)
                self.assertEqual(item['rights'],'pending');self.assertEqual(item['editorial'],'pending')
        finally:module.STUDIO=original;module.WATERMARK_MANIFEST=original_manifest


if __name__=='__main__':unittest.main()
