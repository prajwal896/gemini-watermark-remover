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
    title: 'Local Browser Decode',
    description:
      'Your PNG, JPG, WebP image or MP4, WebM, MOV video is read directly into an in-memory HTML5 Canvas and video pipeline. No network request is ever made.',
  },
  {
    step: 'Step 02',
    title: 'Edge-Aware Inpaint Healing',
    description:
      'Adjust position, size, and strength sliders while inspecting the 4× corner loupe. A dilated sparkle mask replaces 100% of the watermarked region via gradient-preserving Laplace harmonic inpainting.',
  },
  {
    step: 'Step 03',
    title: 'Lossless & Real-Time Export',
    description:
      'Export cleaned images as lossless PNGs at original resolution, or export cleaned videos as WebM/MP4 with audio preservation—free, private, and watermark-free.',
  },
];

export interface SeoArticle {
  title: string;
  body: string;
}

export const SEO_ARTICLES: SeoArticle[] = [
  {
    title: 'Why Gradient-Preserving Inpainting Beats Naive Subtraction',
    body: 'Naive pixel subtraction tries to invert a fixed watermark opacity formula—which often fails on compressed JPGs, WebPs, or video frames and leaves a dark sparkle ghost or dotted edge halo. SparkleClear instead dilates the sparkle mask past every anti-aliased edge and compression halo, replaces 100% of masked pixels using 8-directional boundary seeding and Laplace harmonic diffusion, and feathers strictly into clean background pixels—recovering smooth skies, gradients, and dusk ridges without dark outlines.',
  },
  {
    title: 'Built for Gemini, Veo, Flow & Nano Banana Media',
    body: 'Whether you are exporting concept art from Google Gemini, editing Veo/Flow AI video generations, testing Nano Banana prompts, or preparing Imagen 3 renders, the bottom-right sparkle badge can shift slightly depending on aspect ratio and crop. Our live Position X, Position Y, Size, and Removal Strength sliders let you calibrate the dilated healing mask precisely for both still images and moving videos, verified in the 4× corner loupe before downloading.',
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
      "No. All image decoding, video frame rendering, inpaint healing, and export encoding happen 100% locally in your browser's memory. Your files never leave your device.",
    defaultOpen: true,
  },
  {
    id: 'formats',
    question: 'Which image and video formats are supported?',
    answer:
      'You can upload PNG, JPG, and WebP images of any resolution, as well as MP4, WebM, and MOV videos (including Gemini, Veo, and Flow clips). Cleaned images export as lossless PNGs; cleaned videos export in browser-supported WebM or MP4 format with audio preserved.',
  },
  {
    id: 'sliders',
    question: 'Why include sliders for position, size, and strength?',
    answer:
      'Different Gemini, Veo, and Nano Banana aspect ratios place the sparkle watermark at slightly different margins or scales. The sliders let you align and dilate the healing mask precisely while watching the 4× corner loupe.',
  },
  {
    id: 'pricing',
    question: 'Is this tool free and does it require an account?',
    answer:
      'Yes, SparkleClear is completely free to use for both images and videos with no signup, no daily credit limits, and no secondary watermarks added to your downloads.',
  },
];
