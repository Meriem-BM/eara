import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Soon } from '@web/components/ui/status.tsx';

export function WhatsApp() {
  return (
    <Row icon={<ServiceLogo name="whatsapp" />} title="WhatsApp">
      <Soon />
    </Row>
  );
}
