import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminWorkspace } from '@/features/school/live/LiveSchoolWorkspace';
import { SubscriptionDesk, SubscriptionPhone } from '@/features/school/subscription/SubscriptionViews';

function LiveSubscription() {
  return <LiveAdminWorkspace module="subscription" propKey="subscription" desk={SubscriptionDesk} phone={SubscriptionPhone} loadingLabel="Loading subscription and billing" />;
}

/** Settings › Subscription & Billing (`/(school-admin)/subscription`): plan, learner capacity, usage, invoices and billing settings. */
export default function AdminSubscriptionScreen() {
  return <AdminRoute desk={SubscriptionDesk} phone={SubscriptionPhone} live={LiveSubscription} title="Subscription & Billing" subtitle="Your plan, learner capacity, usage, invoices and payments" />;
}
