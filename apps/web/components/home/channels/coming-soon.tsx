import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { Group, Row } from '@web/components/ui/row.tsx';
import { Soon } from '@web/components/ui/status.tsx';

export function ComingSoon() {
  return (
    <Group title="Coming soon">
      <Row icon={<ServiceLogo name="whatsapp" />} title="WhatsApp">
        <Soon />
      </Row>
    </Group>
  );
}
