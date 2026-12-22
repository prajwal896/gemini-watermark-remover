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
      posX: 24,
      posY: 24,
      size: 48,
      strength: 100,
    },
  },
  {
    id: 'nanobanana',
    label: 'Nano Banana',
    settings: {
      posX: 18,
      posY: 18,
      size: 40,
      strength: 110,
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
    title: 'Local Canvas Decode',
    description:
      'Your PNG, JPG, or WebP file is read directly into an in-memory HTML5 Canvas. No network request is ever made.',
  },
  {
    step: 'Step 02',
    title: 'Inverse Alpha Unblending',
    description:
      'Adjust position, size, and strength sliders while inspecting the 4× corner loupe to subtract the exact sparkle mask.',
  },
  {
    step: 'Step 03',
    title: 'Lossless PNG Export',
    description:
      'Export the cleaned image as an uncompressed PNG at its exact original width and height—free, unlimited, and watermark-free.',
  },
];

export interface SeoArticle {
  title: string;
  body: string;
}

export const SEO_ARTICLES: SeoArticle[] = [
  {
    title: 'Why Mathematical Alpha Unblending Beats AI Inpainting',
    body: 'Most online watermark removers rely on generative AI inpainting, which erases the corner and hallucinates replacement pixels—often leaving smudges or mismatched textures. Because Gemini and Nano Banana imprint their four-pointed sparkle mark using semi-transparent alpha compositing, the original artwork remains intact underneath. By solving the inverse alpha equation pixel-by-pixel, SparkleClear recovers true underlying colors with zero blur.',
  },
  {
    title: 'Built for Gemini, Nano Banana & Imagen Images',
    body: 'Whether you are exporting concept art from Google Gemini, testing Nano Banana generations, or preparing Imagen 3 renders for a design portfolio, the bottom-right sparkle badge can shift slightly depending on aspect ratio and crop. Our live Position X, Position Y, Size, and Removal Strength sliders let you calibrate the mask to any resolution and verify the result in the 4× corner loupe before downloading.',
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
    question: 'Are my images uploaded to any server?',
    answer:
      "No. All image decoding, alpha unblending, and PNG rendering happen 100% locally in your browser's memory. Your files never leave your device.",
    defaultOpen: true,
  },
  {
    id: 'formats',
    question: 'Which image formats and resolutions are supported?',
    answer:
      'You can upload or drag-and-drop PNG, JPG, and WebP images of any resolution. The cleaned output is always exported as a lossless PNG at the exact original pixel dimensions.',
  },
  {
    id: 'sliders',
    question: 'Why include sliders for position, size, and strength?',
    answer:
      'Different Gemini and Nano Banana aspect ratios place the sparkle watermark at slightly different margins or scales. The sliders let you align the unblending mask precisely while watching the 4× corner loupe.',
  },
  {
    id: 'pricing',
    question: 'Is this tool free and does it require an account?',
    answer:
      'Yes, SparkleClear is completely free to use with no signup, no daily credit limits, and no secondary watermarks added to your downloads.',
  },
];
