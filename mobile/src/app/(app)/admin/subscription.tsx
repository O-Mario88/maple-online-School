import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveSchoolSubscription } from '@/features/school/live/LiveSchoolSubscription';
import { SubscriptionDesk, SubscriptionPhone } from '@/features/school/subscription/SubscriptionViews';

/** Settings › Subscription & Billing (`/(school-admin)/subscription`): plan, learner capacity, usage, invoices and billing settings. */
export default function AdminSubscriptionScreen() {
  return <AdminRoute desk={SubscriptionDesk} phone={SubscriptionPhone} live={LiveSchoolSubscription} title="Subscription & Billing" subtitle="Your plan, learner capacity, usage, invoices and payments" />;
}
