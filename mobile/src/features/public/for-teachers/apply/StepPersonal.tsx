/**
 * Step 1, Personal Details (Dec 2026 reference 28). The name and email are the account's own, so they
 * are shown but not asked again; choosing a country fills in its dialling code while the phone is empty.
 */
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';

import { COUNTRIES, GENDERS } from './application';
import { Cols, Label, Radios, Select, TextBox } from './FormParts';
import type { StepProps } from './step-props';

const DIAL_CODES = [...new Set(COUNTRIES.map((c) => c.dial))].map((dial) => ({ key: dial, label: dial }));
const COUNTRY_CHOICES = COUNTRIES.map((c) => ({ key: c.code, label: c.name }));
const DIAL_WIDTH = 120;

export function StepPersonal({ answers: a, change, application }: StepProps) {
  const chooseCountry = (code: string) => {
    const dial = COUNTRIES.find((c) => c.code === code)?.dial;
    change(a.phone === '' && dial ? { country: code, dial_code: dial } : { country: code });
  };
  return (
    <View style={s.card}>
      <View>
        <Text style={s.title} accessibilityRole="header">
          1. Personal Details
        </Text>
        <Text style={s.sub}>Let&apos;s start with your basic information.</Text>
      </View>
      <Cols>
        <TextBox label="Full Name" required icon="person" value={application.fullName} editable={false} />
        <TextBox label="Email Address" required icon="mail" value={application.email} editable={false} />
      </Cols>
      <Cols>
        <View style={s.field}>
          <Label text="Phone Number" required />
          <View style={s.phone}>
            <View style={s.dial}>
              <Select label="Dialling code" quiet value={a.dial_code} choices={DIAL_CODES} placeholder="+256" onChange={(dial_code) => change({ dial_code })} />
            </View>
            <View style={s.grow}>
              <TextBox label="Phone Number" quiet value={a.phone} onChange={(phone) => change({ phone })} placeholder="Enter phone number" keyboardType="phone-pad" autoComplete="tel" maxLength={20} />
            </View>
          </View>
        </View>
        <Select label="Country of Residence" required icon="pin" value={a.country} choices={COUNTRY_CHOICES} placeholder="Select your country" onChange={chooseCountry} />
      </Cols>
      <Cols>
        <TextBox label="Current Location (City/Town)" required icon="pin" value={a.city} onChange={(city) => change({ city })} placeholder="Enter your city or town" maxLength={120} />
        <TextBox label="Date of Birth" required icon="calendar" value={a.birth_date} onChange={(birth_date) => change({ birth_date })} placeholder="YYYY-MM-DD" maxLength={10} autoComplete="birthdate-full" />
      </Cols>
      <View style={s.field}>
        <Label text="Gender" required />
        <Radios choices={GENDERS} value={a.gender} onChange={(gender) => change({ gender })} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, backgroundColor: Maple.surface, padding: Space.xl, gap: Space.lg },
  title: { ...TypeScale.sectionTitle, color: Maple.navy },
  sub: { ...TypeScale.bodySecondary, color: Maple.secondary, marginTop: Space.xxs },
  field: { gap: Space.xs },
  phone: { flexDirection: 'row', gap: Space.xs, alignItems: 'flex-start' },
  dial: { width: DIAL_WIDTH },
  grow: { flex: 1, minWidth: 0 },
});
