import type { SonusUser } from "../api";
import { Row, Screen, Section, Title } from "./ui";

export default function SettingsScreen({ user }: { user: SonusUser }) {
  return (
    <Screen label="Pengaturan">
      <Title>Pengaturan</Title>
      <div className="s2-narrow">
        <Section title="Akun"><div><Row label="Nama" value={user.name} /><Row label="Email" value={user.email || "-"} /></div></Section>
      </div>
    </Screen>
  );
}
