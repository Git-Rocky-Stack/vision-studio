import { GuideCallout } from '../GuideCallout';
import { GuideList } from '../GuideList';
import { UserGuideSection } from '../UserGuideSection';

export function TroubleshootingGuideSection() {
  return (
    <UserGuideSection
      id="guide-troubleshooting"
      title="Troubleshooting"
      summary="What to do when the backend, a download, or a run stops, how updates install, and what leaves your computer."
    >
      <GuideCallout title="The Backend Is Offline" tone="warning">
        <GuideList
          items={[
            <span>
              Give it time first. The first start can take several minutes, and the app waits up to
              five before it reports a failure.
            </span>,
            <span>
              Then choose <strong>Start Backend</strong> in AI &amp; Models. After a crash the app
              restarts the backend by itself twice; a third crash within five minutes stops the
              restarts until you start it again.
            </span>,
            <span>
              If port 8000 is in use by another application, close that application, then start the
              backend again. You do not need to restart Vision Studio.
            </span>,
            <span>
              The cause is in <code>logs/backend.log</code>, inside the app&apos;s data folder:{' '}
              <code>%APPDATA%\vision-studio</code> on Windows,{' '}
              <code>~/Library/Application Support/vision-studio</code> on macOS, and{' '}
              <code>~/.config/vision-studio</code> on Linux.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Settings Locked Or Settings Reset" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Settings Locked</strong> means your system keychain did not unlock the saved
              settings. Unlock it, then choose Try Again. Nothing has been changed.
            </span>,
            <span>
              <strong>Settings Reset</strong> means the settings file could not be read, so the app
              started with the defaults and kept the old file. Set your output folder and add your
              provider accounts again. No project or image was deleted.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Generation Is Slow Or Runs Out Of Memory" tone="info">
        <GuideList
          items={[
            <span>
              Check <strong>Hardware</strong> in the Foundry. Local GPU runs need an NVIDIA RTX
              20-series or GTX 16-series card or newer, or Apple Silicon. A GTX 10-series or older
              card, and any AMD or Intel GPU, runs on the CPU.
            </span>,
            <span>
              For an out-of-memory error, use a smaller model, a smaller size, or fewer control
              layers, and close other programs that use the GPU. Model Fit in the Foundry shows how
              each installed model fits your card.
            </span>,
            <span>
              <strong>FLUX takes many minutes a picture.</strong> On an NVIDIA RTX 30-series card or
              newer with 12 GB or less, it is many times faster when about 44 GB of system memory
              is free. Close other programs, and leave Quantization on Auto in the Performance tab.
              RTX 20-series and GTX 16-series cards cannot use the fast way. After a run, the
              Performance tab lists layer_offload under Applied when it was used.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="The App Refused A File Or A Setup" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Network shares</strong> are not read or written. Copy the file to a local
              folder first. For a library root, map the share to a drive letter and add that folder.
            </span>,
            <span>
              <strong>A gated model</strong>, such as FLUX.1 [dev], needs its license accepted on
              huggingface.co by the account that owns your token. Choose
              Accept license, accept it in your browser, then choose Retry.
            </span>,
            <span>
              <strong>FLUX.1 [dev] and FLUX.1 Fill</strong> also need FLUX.1 [schnell], because they
              use its text encoders and VAE. If you installed it before version 4.0.2, choose
              Install remaining in the Foundry to add the missing 10 GB.
            </span>,
            <span>
              <strong>A missing guide model</strong> means a ControlNet or IP-Adapter model the
              setup needs is not installed. Manage in Foundry takes you to it.
            </span>,
            <span>
              <strong>A model from a library root</strong> cannot be removed by itself. Remove that
              library root instead; its files stay on disk.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Using Your Own ComfyUI" tone="info">
        <p>
          When a ComfyUI server is running at <code>127.0.0.1:8188</code>, plain image runs and
          Stable Video Diffusion runs go to it. You can start it before or after Vision Studio; the
          app connects by itself. Runs it cannot match, such as LoRAs, control layers, SD 1.5 with
          CLIP Skip 2, or a model without a ComfyUI equivalent, stay on the built-in engine.
        </p>
      </GuideCallout>

      <GuideCallout title="Updates" tone="info">
        <p>
          On Windows and Linux the installed app checks for updates by itself, and{' '}
          <strong>About</strong> offers Check for updates. Nothing downloads until you choose
          Download update. A downloaded update installs when you choose Restart to update, or the
          next time you quit. On macOS, download new versions from the Vision Studio website.
        </p>
      </GuideCallout>

      <GuideCallout title="What Leaves Your Computer" tone="accent">
        <GuideList
          items={[
            <span>
              Vision Studio has no telemetry or analytics. Local generation, canvas edits, tagging,
              projects, and assets stay on your computer.
            </span>,
            <span>
              It goes online for the model searches and downloads you start, the update check, and
              the OpenRouter or HuggingFace routes you set up. Those routes receive the prompts
              you send there and, when AI Director is on, the excerpts it adds from your prompts
              and assets.
            </span>,
          ]}
        />
      </GuideCallout>
    </UserGuideSection>
  );
}
