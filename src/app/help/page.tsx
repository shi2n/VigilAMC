import React from 'react';
import { HelpGuideClient } from '@/components/help/HelpGuideClient';
import {
  AGENCY_ADMIN_ITEMS,
  ALL_HELP_ITEMS,
  TECHNICIAN_ITEMS,
  TROUBLESHOOTING_ITEMS,
  WORKFLOW_STEPS,
} from '@/lib/helpGuideData';
import { SITE_CONFIG } from '@/lib/siteConfig';

const PAGE_URL = `${SITE_CONFIG.SITE_URL}/help`;

function buildHelpJsonLd() {
  const faqEntries = [
    ...TROUBLESHOOTING_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.title,
      acceptedAnswer: {
        '@type': 'Answer',
        text: `${item.summary} ${item.details.join(' ')}`,
      },
    })),
    {
      '@type': 'Question',
      name: 'How do Agency Profile and White-Label Branding settings affect Form-B reports and SLA timers in VigilAMC?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: `${AGENCY_ADMIN_ITEMS[0].summary} ${AGENCY_ADMIN_ITEMS[0].details.join(' ')}`,
      },
    },
    {
      '@type': 'Question',
      name: 'How do Technician Skill Tags, Working Hours, and Availability affect automatic job dispatch in VigilAMC?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: `${TECHNICIAN_ITEMS[0].summary} ${TECHNICIAN_ITEMS[1].summary}`,
      },
    },
    {
      '@type': 'Question',
      name: 'How do Agency Admin settings and Technician settings work together in VigilAMC?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: WORKFLOW_STEPS.map(
          (step) => `Step ${step.stepNumber} (${step.title}): ${step.description}`
        ).join(' '),
      },
    },
  ];

  const uniqueImages = Array.from(
    new Map(
      ALL_HELP_ITEMS.map((item) => [
        item.screenshot.src,
        {
          '@type': 'ImageObject',
          url: `${SITE_CONFIG.SITE_URL}${item.screenshot.src}`,
          caption: item.screenshot.caption,
          description: item.screenshot.alt,
        },
      ])
    ).values()
  );

  return [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: SITE_CONFIG.SITE_URL,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Help & Settings Guide',
          item: PAGE_URL,
        },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      '@id': `${PAGE_URL}#guide`,
      headline: 'VigilAMC Help & Settings Guide: Agency Admin, Technician App & Troubleshooting',
      description:
        'Complete self-serve documentation covering VigilAMC Agency Admin workspace settings, Technician field app preferences, automatic dispatch matching, and troubleshooting FAQs with real screen previews.',
      url: PAGE_URL,
      inLanguage: 'en-IN',
      datePublished: '2026-12-06',
      dateModified: '2026-12-06',
      author: {
        '@type': 'Organization',
        name: 'VigilAMC Technologies',
        url: SITE_CONFIG.SITE_URL,
      },
      publisher: {
        '@type': 'Organization',
        name: 'VigilAMC Technologies',
        url: SITE_CONFIG.SITE_URL,
        logo: {
          '@type': 'ImageObject',
          url: `${SITE_CONFIG.SITE_URL}/brand/logo-tile-512.png`,
        },
      },
      about: {
        '@type': 'SoftwareApplication',
        name: SITE_CONFIG.COMPANY_NAME,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web, Android, iOS',
        url: SITE_CONFIG.SITE_URL,
      },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['[data-speakable="true"]', '#workflows h2', '#troubleshooting h2'],
      },
      image: uniqueImages,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      name: 'How Agency Admin and Technician Settings Work Together in VigilAMC',
      description:
        'Three-step setup connecting Agency Admin service categories, rate cards, and SLAs with Technician skill tags, working hours, and alerts for automated job dispatch.',
      image: `${SITE_CONFIG.SITE_URL}/images/help/workflow-matching-lifecycle.png`,
      step: WORKFLOW_STEPS.map((step, index) => ({
        '@type': 'HowToStep',
        position: index + 1,
        name: `${step.title} (${step.role})`,
        text: `${step.description} Key settings: ${step.highlights.join(', ')}.`,
        url: `${PAGE_URL}#workflows`,
        image: `${SITE_CONFIG.SITE_URL}${step.screenshot.src}`,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqEntries,
    },
  ];
}

export default function HelpPage() {
  const jsonLd = buildHelpJsonLd();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <HelpGuideClient />
    </>
  );
}
