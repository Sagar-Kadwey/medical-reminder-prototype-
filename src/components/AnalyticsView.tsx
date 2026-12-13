// Medical Reminder — Firebase Edition (v2.0.0)
import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { getDashboardData } from '../lib/firestoreStore';
import type { DashboardData } from '../types';
import { AnimatedNumber, StaggerGrid, StaggerItem } from './MotionPrimitives';

export const AnalyticsView: React.FC = () => {
  const { firebaseUser, settings, t } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getDashboardData(firebaseUser.uid, settings);
      setData(res);
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to load analytics.'));
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, settings]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="h-80 bg-white border border-zinc-200 rounded-2xl animate-pulse" />
        <div className="h-80 bg-white border border-zinc-200 rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
        {error}
      </div>
    );
  }

  const refill = data?.analytics.refillConversion || {
    due: 0,
    reminded: 0,
    purchased: 0,
    conversionRate: 0,
  };

  const pieData = [
    { name: 'Due', value: refill.due, color: '#C2410C' },
    { name: t.refills.filterReminded, value: refill.reminded, color: '#0369A1' },
    { name: t.refills.filterPurchased, value: refill.purchased, color: '#15803D' },
  ];

  const stockColors: Record<string, string> = {
    expired: '#B91C1C',
    expiring_soon: '#C2410C',
    expiring: '#B45309',
    safe: '#15803D',
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900">
          {t.analytics.title}
        </h1>
        <p className="text-sm text-zinc-600 mt-0.5">{t.analytics.subtitle}</p>
      </div>

      <StaggerGrid className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Orders per Week */}
        <StaggerItem className="lg:col-span-7 bg-white border border-zinc-200 rounded-2xl p-6">
          <h2 className="font-display text-base font-bold text-zinc-900 mb-4">
            {t.analytics.ordersPerWeek}
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.analytics.ordersPerWeek || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F4F4F5" vertical={false} />
                <XAxis
                  dataKey="week"
                  tick={{ fontSize: 12, fill: '#52525B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: '#52525B' }}
                  axisLine={false}
                  tickLine={false}
                  width={30}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E4E4E7',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="orders"
                  name="Total Orders"
                  fill="#C2410C"
                  radius={[6, 6, 0, 0]}
                  isAnimationActive
                  animationDuration={500}
                />
                <Bar
                  dataKey="delivered"
                  name="Delivered"
                  fill="#18181B"
                  radius={[6, 6, 0, 0]}
                  isAnimationActive
                  animationDuration={650}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </StaggerItem>

        {/* Refill Conversion Rate */}
        <StaggerItem className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-zinc-900">
              {t.analytics.refillConversion}
            </h2>
            <div className="text-right">
              <span className="text-xs text-zinc-600">{t.analytics.conversionRate}</span>
              <p className="font-display text-2xl font-bold tabular-nums text-emerald-800">
                <AnimatedNumber value={refill.conversionRate} />%
              </p>
            </div>
          </div>

          <div className="h-56 my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={80}
                  paddingAngle={3}
                  isAnimationActive
                  animationDuration={550}
                >
                  {pieData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E4E4E7',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-zinc-100 text-center">
            {pieData.map((item) => (
              <div key={item.name}>
                <p className="text-xs text-zinc-600">{item.name}</p>
                <p className="font-mono text-base font-bold tabular-nums text-zinc-900 mt-0.5">
                  <AnimatedNumber value={item.value} />
                </p>
              </div>
            ))}
          </div>
        </StaggerItem>

        {/* Stock Value Near Expiry */}
        <StaggerItem className="lg:col-span-12 bg-white border border-zinc-200 rounded-2xl p-6">
          <h2 className="font-display text-base font-bold text-zinc-900 mb-4">
            {t.analytics.stockValueExpiry}
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.analytics.stockValueNearExpiry || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F4F4F5" vertical={false} />
                <XAxis
                  dataKey="bucket"
                  tick={{ fontSize: 12, fill: '#52525B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: '#52525B' }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  formatter={(value: unknown) => [`₹${Number(value).toLocaleString()}`, 'Stock Value']}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E4E4E7',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="value" radius={[8, 8, 0, 0]} isAnimationActive animationDuration={600}>
                  {(data?.analytics.stockValueNearExpiry || []).map((entry) => (
                    <Cell key={entry.key} fill={stockColors[entry.key] || '#C2410C'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </StaggerItem>
      </StaggerGrid>
    </div>
  );
};
