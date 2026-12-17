import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { Group, Row } from '@web/components/ui/row.tsx';
import { Soon } from '@web/components/ui/status.tsx';

export function ComingSoon() {
  return (
    <Group title="Coming soon">
      <Row icon={<ServiceLogo name="whatsapp" />} title="WhatsApp">
        <Soon />
      </Row>
      <Row icon={<ServiceLogo name="slack" />} title="Slack">
        <Soon />
      </Row>
      <Row icon={<GmailAndOutlook />} title="Gmail and Outlook">
        <Soon />
      </Row>
    </Group>
  );
}

function GmailAndOutlook() {
  return (
    <span className="flex gap-0.5">
      <ServiceLogo name="gmail" size={13} />
      <ServiceLogo name="outlook" size={13} />
    </span>
  );
}
