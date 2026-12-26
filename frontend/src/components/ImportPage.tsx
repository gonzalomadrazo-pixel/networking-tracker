import { AppLayout } from './AppLayout';
import { ImportFirms } from './ImportFirms';
import { go } from '../lib/route';

export function ImportPage({ userEmail }: { userEmail: string }) {
  return (
    <AppLayout page="import" userEmail={userEmail}>
      <div className="nt-page">
        <div className="nt-page-head">
          <div>
            <div className="nt-kicker">Workspace</div>
            <h1 className="nt-title">Import</h1>
            <p className="nt-subtitle">Preview a JSON seed, then add only the firms you do not already have.</p>
          </div>
        </div>
        <div className="nt-panel">
          <ImportFirms userEmail={userEmail} onImported={() => go('#/firms')} />
        </div>
      </div>
    </AppLayout>
  );
}
