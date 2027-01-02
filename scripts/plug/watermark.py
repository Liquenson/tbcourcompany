"""Fail-closed renderer policy for the official TBC watermark."""
import hashlib
import json
from pathlib import Path

POLICY_PATH = Path(__file__).with_name('watermark-policy.json')


class WatermarkBlocked(ValueError):
    def __init__(self, code):
        super().__init__(code)
        self.code = code


def load_policy():
    value = json.loads(POLICY_PATH.read_text(encoding='utf-8'))
    required = {
        'schema': 1,
        'profileId': 'tbc-watermark-v2',
        'text': '© TBC Our Company',
        'font': {'family': 'Inter', 'style': 'Light', 'weight': 300,
                 'source': 'https://github.com/rsms/inter/releases/tag/v4.1',
                 'licenseStatus': 'verified',
                 'sha256': '164414f0aacbe98a7e64addc43f7b3bfd2e32f7b90e101feeab227f14c371bda',
                 'assetPath': 'scripts/plug/assets/Inter-Light.ttf',
                 'licenseFile': 'docs/licenses/Inter-OFL-1.1.txt',
                 'licenseSha256': '262481e844521b326f5ecd053e59b98c8b2da78c8ee1bdbb6e8174305e54935a'},
        'color': '#EEE9E1', 'opacity': 0.65, 'position': 'bottom-right',
        'horizontalMargin': 0.025, 'verticalMargin': 0.025,
        'trackingEm': 0.025, 'fontSizeShortEdge': 0.024, 'background': 'transparent',
        'shadow': {'conditional': True, 'color': '#000000', 'opacity': 0.3,
                   'blurPixels': 1.2, 'offsetPixels': 1},
    }
    if any(value.get(key) != expected for key, expected in required.items()):
        raise WatermarkBlocked('WATERMARK_POLICY_INVALID')
    if not isinstance(value.get('enabled'), bool):
        raise WatermarkBlocked('WATERMARK_POLICY_INVALID')
    return value


def select_font(records, family='Inter', style='Light'):
    """Return only an exact family/style match; never accept fontconfig fallback."""
    family_key = family.casefold()
    style_key = style.casefold()
    for row in records:
        columns = row.rstrip('\n').split('\t')
        if len(columns) != 3:
            continue
        families, styles, file_name = columns
        names = {name.strip().casefold() for name in families.split(',')}
        style_names = {name.strip().casefold() for name in styles.split(',')}
        if family_key in names and style_key in style_names:
            path = Path(file_name)
            if path.is_absolute() and path.is_file() and not path.is_symlink():
                return path.resolve(strict=True)
    return None


def resolve_font(policy=None):
    policy = policy or load_policy()
    font = Path(__file__).resolve().parents[2] / policy['font']['assetPath']
    if font.is_symlink() or not font.is_file():
        raise WatermarkBlocked('WATERMARK_FONT_UNAVAILABLE')
    font = font.resolve(strict=True)
    if policy['font']['licenseStatus'] != 'verified':
        raise WatermarkBlocked('WATERMARK_FONT_LICENSE_UNVERIFIED')
    if policy.get('enabled') is not True:
        raise WatermarkBlocked('WATERMARK_PROFILE_DISABLED')
    try:
        actual = hashlib.sha256(font.read_bytes()).hexdigest()
    except OSError as error:
        raise WatermarkBlocked('WATERMARK_FONT_UNREADABLE') from error
    if actual != policy['font']['sha256']:
        raise WatermarkBlocked('WATERMARK_FONT_HASH_MISMATCH')
    license_path = Path(__file__).resolve().parents[2] / policy['font']['licenseFile']
    try:
        license_bytes = license_path.read_bytes()
    except OSError as error:
        raise WatermarkBlocked('WATERMARK_LICENSE_UNAVAILABLE') from error
    if (hashlib.sha256(license_bytes).hexdigest() != policy['font']['licenseSha256']
            or b'SIL OPEN FONT LICENSE Version 1.1' not in license_bytes):
        raise WatermarkBlocked('WATERMARK_LICENSE_INVALID')
    try:
        from PIL import ImageFont
        if ImageFont.truetype(str(font), 32).getname() != ('Inter', 'Light'):
            raise WatermarkBlocked('WATERMARK_FONT_FAMILY_MISMATCH')
    except OSError as error:
        raise WatermarkBlocked('WATERMARK_FONT_UNREADABLE') from error
    return font


def overlay(width, height, label, background=None):
    from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageStat

    if (not isinstance(width, int) or not isinstance(height, int) or width <= 0 or height <= 0
            or not isinstance(label, str)):
        raise WatermarkBlocked('WATERMARK_DIMENSIONS')
    policy = load_policy()
    font_path = resolve_font(policy)
    if label != policy['text']:
        raise WatermarkBlocked('WATERMARK_TEXT_MISMATCH')
    font_size = max(10, round(min(width, height) * policy['fontSizeShortEdge']))
    layer = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    margin_x = round(width * policy['horizontalMargin'])
    margin_y = round(height * policy['verticalMargin'])
    tracking = max(1, round(font_size * policy['trackingEm']))
    # Keep the brand readable but allow genuinely small synthetic/source assets to fit.
    # Production-sized images remain at the configured 2.4% short-edge scale.
    while font_size >= 4:
        font = ImageFont.truetype(str(font_path), font_size)
        advances = [draw.textlength(char, font=font) for char in label]
        text_width = sum(advances) + tracking * max(0, len(label) - 1)
        if text_width <= width - 2 * margin_x:
            break
        font_size -= 1
    else:
        raise WatermarkBlocked('WATERMARK_TEXT_TOO_WIDE')
    bbox = draw.textbbox((0, 0), label, font=font)
    x = width - margin_x - text_width
    y = height - margin_y - bbox[3]
    need_shadow = background is None
    if background is not None:
        if background.size != (width, height):
            raise WatermarkBlocked('WATERMARK_BACKGROUND_DIMENSIONS')
        patch = background.convert('L').crop((max(0, round(x)), max(0, round(y)), width - margin_x, height - margin_y))
        need_shadow = ImageStat.Stat(patch).mean[0] >= 150 if patch.width and patch.height else False
    alpha = round(255 * policy['opacity'])
    if need_shadow:
        shadow_alpha = round(255 * policy['shadow']['opacity'])
        sx, sy = policy['shadow']['offsetPixels'], policy['shadow']['offsetPixels']
        shadow = Image.new('RGBA', (width, height), (0, 0, 0, 0))
        shadow_draw = ImageDraw.Draw(shadow)
        pen = x
        for char, advance in zip(label, advances):
            shadow_draw.text((pen + sx, y + sy), char, font=font, fill=(0, 0, 0, shadow_alpha))
            pen += advance + tracking
        layer.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(policy['shadow']['blurPixels'])))
    pen = x
    colour = tuple(int(policy['color'][i:i + 2], 16) for i in (1, 3, 5)) + (alpha,)
    for char, advance in zip(label, advances):
        draw.text((pen, y), char, font=font, fill=colour)
        pen += advance + tracking
    return layer
