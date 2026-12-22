import type { WatermarkSettings } from '../lib/watermark';

export const REPO_URL = 'https://github.com/prajwal896/gemini-watermark-remover';
export const REPO_DISPLAY = 'github.com/prajwal896/gemini-watermark-remover';
export const PLACEHOLDER_UPI_ID = 'creator-placeholder@upi';

export interface ModelPreset {
  id: 'gemini' | 'nanobanana';
  label: string;
  settings: Omit<WatermarkSettings, 'smoothSeam'>;
}

export const MODEL_PRESETS: ModelPreset[] = [
  {
    id: 'gemini',
    label: 'Gemini / Imagen',
    settings: {
      posX: 32,
      posY: 32,
      size: 48,
      strength: 100,
    },
  },
  {
    id: 'nanobanana',
    label: 'Nano Banana',
    settings: {
      posX: 64,
      posY: 64,
      size: 96,
      strength: 100,
    },
  },
];

export interface HowItWorksStep {
  step: string;
  title: string;
  description: string;
}

export const HOW_IT_WORKS_STEPS: HowItWorksStep[] = [
  {
    step: 'Step 01',
    title: 'Local Decode & Auto-Detect',
    description:
      'Your image or video loads directly into an HTML5 Canvas in memory. SparkleClear scans the bottom-right quadrant using template gradient matching and dual-polarity scoring to lock onto the sparkle automatically.',
  },
  {
    step: 'Step 02',
    title: 'Inverse Alpha Unblending',
    description:
      'Because the white sparkle is alpha-composited as Watermarked = Original × (1 − α) + 255 × α, SparkleClear resamples the calibrated 48px or 96px alpha template and solves for the exact original RGB per channel with zero blur.',
  },
  {
    step: 'Step 03',
    title: 'Verify & Lossless Export',
    description:
      'Inspect the 4× bottom-right loupe and fine-tune sliders if needed. Save cleaned images as lossless PNGs at original resolution, or export cleaned videos as WebM/MP4 locally with audio preserved where supported.',
  },
];

export interface SeoArticle {
  title: string;
  body: string;
}

export const SEO_ARTICLES: SeoArticle[] = [
  {
    title: 'Why Mathematical Alpha Unblending Beats AI Inpainting',
    body: 'Generative inpainting guesses missing pixels, which often smears fine foliage, fabric, film grain, or text beneath the corner badge. Because Gemini’s bottom-right sparkle is a translucent white overlay, reversing the blend formula—Original = (Watermarked − 255 × α) / (1 − α)—recovers the true underlying colors sharply and deterministically. On heavily compressed JPGs or dark edges where template opacity slightly overshoots, a non-black guard blends toward surrounding clean pixels to prevent dark ghosts.',
  },
  {
    title: 'Calibrated for Gemini, Imagen, Nano Banana & Veo',
    body: 'Media ≤1024px typically carries a 48×48 sparkle at a 32px margin, while larger renders use a 96×96 mark at a 64px margin. SparkleClear selects the matching template automatically, scans the bottom-right corner on upload (or first video frame) to refine position and scale, and gives you manual Position X, Position Y, Size, and Removal Strength sliders plus a 4× loupe for exact calibration.',
  },
];

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  defaultOpen?: boolean;
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'privacy',
    question: 'Are my images or videos uploaded to any server?',
    answer:
      "No. All image decoding, video frame rendering, alpha unblending, and export encoding happen 100% locally in your browser's memory. Your files never leave your device.",
    defaultOpen: true,
  },
  {
    id: 'formats',
    question: 'Which image and video formats are supported?',
    answer:
      'You can upload PNG, JPG, and WebP images of any resolution, as well as MP4, WebM, and MOV videos (including Gemini, Veo, and Flow clips). Cleaned images export as lossless PNGs; cleaned videos export in browser-supported WebM or MP4 format with audio preserved where allowed.',
  },
  {
    id: 'sliders',
    question: 'Why include sliders for position, size, and strength?',
    answer:
      'Different Gemini, Veo, and Nano Banana aspect ratios place the sparkle watermark at slightly different margins or scales. Auto-detect handles standard placements immediately, while the sliders let you align the unblending template precisely while watching the 4× corner loupe.',
  },
  {
    id: 'pricing',
    question: 'Is this tool free and does it require an account?',
    answer:
      'Yes, SparkleClear is completely free to use for both images and videos with no signup, no daily credit limits, and no secondary watermarks added to your downloads.',
  },
];
