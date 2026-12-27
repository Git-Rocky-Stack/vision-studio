import { useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Led } from '@/components/hardware';

type TokenSetter = (token: string) => Promise<{ success: boolean; persisted?: boolean }>;

/**
 * One provider's write-only token field. The main process encrypts the token
 * with the OS and keeps it for the next launch (electron/services/
 * downloadTokens.ts); without OS encryption it is held until the app quits, and
 * the reply says so. It is never read back, so the field clears on a successful
 * save and shows a confirmation rather than echoing the value.
 */
function TokenRow({
  provider,
  placeholder,
  onSave,
}: {
  provider: string;
  placeholder: string;
  onSave: TokenSetter | undefined;
}) {
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<null | 'saved' | 'session'>(null);

  const save = async () => {
    if (!token.trim() || !onSave) return;
    setSaving(true);
    setSaved(null);
    try {
      const result = await onSave(token);
      if (result?.success) {
        setSaved(result.persisted === false ? 'session' : 'saved');
        setToken('');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-end gap-2">
      <div className="flex-1">
        <Input
          label={`${provider} token`}
          type="password"
          autoComplete="off"
          value={token}
          placeholder={placeholder}
          onChange={(event) => {
            setToken(event.target.value);
            setSaved(null);
          }}
        />
      </div>
      <Button
        variant="secondary"
        size="sm"
        aria-label={`Save ${provider}`}
        isLoading={saving}
        loadingLabel="Saving"
        onClick={save}
      >
        Save
      </Button>
      {saved && (
        <span role="status" className="inline-flex flex-shrink-0 items-center gap-1.5 pb-2.5">
          <Led color="play" />
          <span className="mono-label text-status-success">
            {saved === 'session' ? 'Saved until you quit' : 'Saved'}
          </span>
        </span>
      )}
    </div>
  );
}

/**
 * Hugging Face + CivitAI access tokens for gated/rate-limited hub access. Models
 * the Vision Studio server hosts never need one.
 * Tokens are write-only: encrypted by the main process (auth IPC ->
 * downloadTokens.ts) and never surfaced back to the renderer.
 */
export function ModelTokensBar() {
  const auth = window.electron?.auth;
  return (
    <div className="space-y-3">
      <div>
        <h2 className="type-section">Access Tokens</h2>
        <p className="mt-1 type-caption">
          The setup models need no token. Add one for gated or rate-limited models you find in
          Discover. Tokens are saved encrypted on this computer and cannot be read back.
        </p>
      </div>
      <TokenRow
        provider="Hugging Face"
        placeholder="Starts with hf_"
        onSave={auth?.setHfToken}
      />
      <TokenRow provider="CivitAI" placeholder="CivitAI API key" onSave={auth?.setCivitaiToken} />
    </div>
  );
}
