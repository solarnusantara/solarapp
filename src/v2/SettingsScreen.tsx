import type { SonusUser } from "../api";
import { switchUi } from "./flag";
import { Row, Screen, Section, Title } from "./ui";

export default function SettingsScreen({ user }: { user: SonusUser }) {
  return (
    <Screen label="Pengaturan">
      <Title>Pengaturan</Title>
      <div className="s2-narrow">
        <Section title="Akun"><div><Row label="Nama" value={user.name} /><Row label="Email" value={user.email || "-"} /></div></Section>
        <Section title="Tampilan">
          <p className="s2-note">Tampilan lama masih bisa dipakai. Proyek dan datanya sama.</p>
          <div><button type="button" className="s2-btn" onClick={() => switchUi("v1")}>Pakai tampilan lama</button></div>
        </Section>
      </div>
    </Screen>
  );
}
