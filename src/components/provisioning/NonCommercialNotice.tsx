import type { ProvisionModel } from '@/types/model';

function openExternal(url: string) {
  void window.electron?.app?.openExternal(url);
}

/** Inline link to a license's full text, opened in the browser. */
export function LicenseLink({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => openExternal(url)}
      className="text-accent-primary underline decoration-border underline-offset-2 hover:text-accent-primary-hover"
    >
      {children}
    </button>
  );
}

/**
 * What every install surface says about a model whose license allows
 * non-commercial use only (provision-overrides.json non_commercial_auto, today
 * the OpenPose annotator): that the full install includes it, that it is for
 * non-commercial use only, and where its license is. Sentence content only;
 * the caller supplies the element (a list item or a caption paragraph).
 */
export function NonCommercialNotice({ model, extra }: { model: ProvisionModel; extra?: string }) {
  return (
    <>
      {model.status === 'ready'
        ? `${model.name} is installed and is for non-commercial use only.`
        : `The full install includes ${model.name}, which is for non-commercial use only.`}{' '}
      Commercial use needs a separate license from its owner.
      {extra ? ` ${extra}` : null}
      {model.license_url ? (
        <>
          {' '}
          <LicenseLink url={model.license_url}>{`Read the ${model.name} license`}</LicenseLink>
        </>
      ) : null}
    </>
  );
}
