import { AutomationScreen } from './automation-screen';
import { MarketplaceScreen } from './marketplace-screen';
import { SettingsScreen } from './settings-screen';

type SecondaryScreenProps = { section: 'automations' | 'marketplace' | 'settings' };

function SecondaryScreen({ section }: SecondaryScreenProps) {
  switch (section) {
    case 'automations': return <AutomationScreen />;
    case 'marketplace': return <MarketplaceScreen />;
    case 'settings': return <SettingsScreen />;
  }
}

export { SecondaryScreen };
export type { SecondaryScreenProps };
