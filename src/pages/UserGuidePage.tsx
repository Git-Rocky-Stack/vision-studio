import { GettingStartedGuideSection } from '@/components/user-guide/sections/GettingStartedGuideSection';
import { GenerateGuideSection } from '@/components/user-guide/sections/GenerateGuideSection';
import { CanvasGuideSection } from '@/components/user-guide/sections/CanvasGuideSection';
import { StoryGuideSection } from '@/components/user-guide/sections/StoryGuideSection';
import { TimelineGuideSection } from '@/components/user-guide/sections/TimelineGuideSection';
import { WorkflowsGuideSection } from '@/components/user-guide/sections/WorkflowsGuideSection';
import { AssetsGuideSection } from '@/components/user-guide/sections/AssetsGuideSection';
import { SettingsGuideSection } from '@/components/user-guide/sections/SettingsGuideSection';
import { TroubleshootingGuideSection } from '@/components/user-guide/sections/TroubleshootingGuideSection';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';

const GUIDE_LINKS = [
  { href: '#guide-start-here', label: 'Start Here' },
  { href: '#guide-generate', label: 'Generate' },
  { href: '#guide-canvas', label: 'Canvas' },
  { href: '#guide-story', label: 'Story' },
  { href: '#guide-timeline', label: 'Timeline' },
  { href: '#guide-workflows', label: 'Workflows' },
  { href: '#guide-assets', label: 'Assets' },
  { href: '#guide-settings', label: 'Settings' },
  { href: '#guide-troubleshooting', label: 'Troubleshooting' },
] as const;

export function UserGuidePage() {
  return (
    // A Settings tab: the Settings panel supplies the h1, the scroller and the
    // padding, exactly as it does for every other tab.
    <div>
      <div className="max-w-3xl">
        <h2 className="type-title">User Guide</h2>
        <p className="mt-2 text-text-body">
          Vision Studio is local-first: generation runs on your own GPU by default. Bring your own
          OpenRouter key or Hugging Face token (BYOK) only when you want a hosted route. Use one
          active account at a time, choose per account where prompt tools, still images, and video
          run, install and manage models in the Foundry, and move work through Story, Timeline,
          Workflows, Canvas, Viewer, and Assets without breaking context.
        </p>

        <nav aria-label="Guide sections" className="mt-6 flex flex-wrap items-center gap-3">
          <span className="mono-label text-text-muted">Jump to</span>
          <div className={SEGMENT_GROUP_CLASS}>
            {GUIDE_LINKS.map((link) => (
              <a key={link.href} href={link.href} className={segmentClass(false)}>
                {link.label}
              </a>
            ))}
          </div>
        </nav>
      </div>

      <div className="mt-8">
        <GettingStartedGuideSection />
        <GenerateGuideSection />
        <CanvasGuideSection />
        <StoryGuideSection />
        <TimelineGuideSection />
        <WorkflowsGuideSection />
        <AssetsGuideSection />
        <SettingsGuideSection />
        <TroubleshootingGuideSection />
      </div>
    </div>
  );
}
