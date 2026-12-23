import { GuideCallout } from '../GuideCallout';
import { GuideList } from '../GuideList';
import { GuideStepList } from '../GuideStepList';
import { UserGuideSection } from '../UserGuideSection';

export function AssetsGuideSection() {
  return (
    <UserGuideSection
      id="guide-assets"
      title="Assets"
      summary="Review, organize, tag, and export generated media. Local and hosted output share one library."
    >
      <GuideList
        items={[
          <span>
            Assets lists what the app generates, imports, or exports from Canvas, whether it was
            written to the internal app output folder or to a custom output folder you configure in
            Settings. It does not scan those folders, so a file you copy into one yourself does not
            appear; use Import instead.
          </span>,
          <span>
            Collections group assets by hand or by rule, and the prompt-based tagging mode decides
            whether tags are derived on generation, in the background, on demand, or not at all.
          </span>,
          <span>
            Exports are checked in the main process, so media can only be copied into your
            Desktop, Documents, Downloads, Pictures, or Videos folders.
          </span>,
        ]}
      />

      <GuideStepList
        steps={[
          {
            title: 'Browse the asset library',
            description:
              'Open Assets to see your generated and imported files. The 500 most recent are kept between sessions; older files stay on disk but leave the library when the app restarts. Search by name, prompt, or model, filter by type (All, Image, Video, Audio), and switch between Grid and List views. The grid is virtualized, so large libraries scroll smoothly.',
          },
          {
            title: 'Import outside media',
            description:
              'Use the Import button to pick external images, videos, or audio. Imports are copied into an imports folder inside your output folder, so the originals stay untouched.',
          },
          {
            title: 'Build a collection',
            description:
              'Choose New Collection on the Collections page, rename it with Rename on its card, then use Add to collection on an asset tile in Assets. You can also create a new collection straight from the Add to collection menu. For a rule-based collection, choose Smart Collection on the Collections page instead (see Collections below).',
          },
          {
            title: 'Tag and analyze',
            description:
              'Pick a prompt-based tagging mode that fits your workflow in the AI & Models tab of Settings, under Prompt-Based Tagging (see the modes below). Analysis matches a built-in word list of style, subject, color, and mood terms against the prompt you wrote for that asset (the negative prompt is ignored), with no cloud call and no separate model. Use Analyze on the Collections page to clear the untagged backlog. You can also add a custom tag in the smart collection dialog: it is not attached to assets by hand, it matches every asset whose prompt contains it as a whole word, and Delete removes it. Tags cannot be renamed.',
          },
          {
            title: 'Open, export, or delete',
            description:
              'In Grid view, hover or focus a tile to show its buttons; in List view they are always shown: Favorite, Open (selects it in the Viewer on the Generate tab; not for audio), Extract frame (video only; opens a still on the Canvas tab), Export, Add to collection, and Delete. Click tiles to select several, then use Export in the selection bar to copy them to a folder. Delete always asks first, then removes the file from disk and takes it out of every collection.',
          },
        ]}
      />

      <GuideCallout title="Keyboard In The Library" tone="info">
        <GuideList
          items={[
            <span>
              Press Tab until an asset has the focus. Left and Right move to the asset before or
              after it, Up and Down move one row, and Home and End jump to the first and last.
            </span>,
            <span>
              Space selects or deselects the asset. Enter opens it in Viewer (not for audio). Delete
              asks, then deletes that one asset, even when others are selected.
            </span>,
            <span>
              Press Tab again to reach the asset's own buttons. While a button has the focus, these
              keys act on the button instead.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="One Library For Local And Hosted Output" tone="accent">
        <p>
          OpenRouter and HuggingFace results are written into your output folder (under dated{' '}
          <code>openrouter/</code> and <code>huggingface/</code> folders) before they are synced
          back into Assets, and Canvas exports land in <code>edits/</code>. You do not need a
          separate hosted gallery to find BYOK output: search, collections, and tags see hosted and
          local results together.
        </p>
      </GuideCallout>

      <GuideCallout title="Tagging Modes" tone="info">
        <GuideList
          items={[
            <span>
              <strong>On Generation</strong> (default): every newly generated asset is analyzed and
              tagged the moment it lands in the library. Imported files and Canvas exports are not
              tagged until you run Analyze.
            </span>,
            <span>
              <strong>Background Batch</strong>: new assets queue instead of being tagged as they
              land, and the queue is tagged in one pass once the app has been idle for a while.
            </span>,
            <span>
              <strong>On Demand</strong>: nothing is tagged automatically; the Analyze button on
              the Collections page shows how many assets are still untagged and tags them when you
              ask. Once every asset is tagged it is replaced by an All assets tagged status.
            </span>,
            <span>
              <strong>Off</strong>: tagging is disabled and the Collections page reads Tagging off.
              The library still works normally for browsing, exporting, and collections.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Collections" tone="info">
        <GuideList
          items={[
            <span>
              A manual collection holds an explicit list of assets. Its contents only change when
              you add an asset with Add to collection or remove one from the open collection.
            </span>,
            <span>
              A smart collection follows a rule instead. Choose Smart Collection on the Collections
              page and set any of Prompt contains, Model, Created between, and Tags; an asset must
              match every rule you set. It is filled when you create it and checked again each time
              tagging runs, and Refresh on its card or in the open collection re-runs its rules at
              any time. Its card carries a Smart badge and shows the tags it matches on.
            </span>,
            <span>
              Click a collection card to open it below the grid. In a manual collection, hover an
              asset there and choose Remove. A manual collection card has Rename and Delete; a smart
              collection card has Refresh and Delete. Deleting a collection never deletes its
              assets.
            </span>,
            <span>
              Filter the grid by All, Manual, Smart, Tagged (every member analyzed), or Untagged
              (analysis still outstanding), and search collections by name.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Tag Categories" tone="info">
        <GuideList
          items={[
            <span>
              <strong>Style</strong>: the visual style named in the prompt (photorealistic,
              anime, watercolor, and so on).
            </span>,
            <span>
              <strong>Subject</strong>: the subject named in the prompt (portrait, landscape,
              product, character).
            </span>,
            <span>
              <strong>Color</strong>: color words named in the prompt (red, teal, golden, and so
              on).
            </span>,
            <span>
              <strong>Mood</strong>: the emotional register named in the prompt (calm, dramatic,
              energetic).
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Batch Result Management" tone="info">
        <GuideList
          items={[
            <span>
              After a run, Export all in the batch panel copies every batch result to a folder you
              choose, and Delete all removes them after you confirm.
            </span>,
            <span>
              Failed prompts keep their card and are marked failed, so you always know what
              produced what. There is no retry control; resubmit the prompt in a new batch.
            </span>,
            <span>
              Batch results are also full members of the Assets library.
            </span>,
          ]}
        />
      </GuideCallout>

      <GuideCallout title="Path Safety" tone="warning">
        <GuideList
          items={[
            <span>
              Reads and deletes only resolve inside managed output folders; reveal also accepts a
              file you exported into Desktop, Documents, Downloads, Pictures, or Videos. Imports go
              through a managed copy so external paths never become library entries directly.
            </span>,
            <span>
              Exports only land inside Desktop, Documents, Downloads, Pictures, or Videos. Your
              home folder itself is not an allowed destination; a folder outside those locations
              is rejected.
            </span>,
            <span>
              Clear Cache (in Settings, on the General tab) empties the internal app output folder only.
              Custom output folders are preserved, but anything stored in the internal folder,
              including imports made while no custom output folder was set, is removed. It also
              clears the Batch results list.
            </span>,
          ]}
        />
      </GuideCallout>
    </UserGuideSection>
  );
}
