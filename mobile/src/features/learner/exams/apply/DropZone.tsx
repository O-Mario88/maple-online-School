/** Where files are dropped or chosen: the exam application's Documents step, and a centre's registration evidence. */
import { createElement, type DragEvent, useState } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import type { LocalFile } from '@/lib/network/feedback-media';

const isWeb = Platform.OS === 'web';

function toLocalFile(f: File): LocalFile {
  return { uri: '', name: f.name, type: f.type, size: f.size, file: f };
}

interface DropZoneProps {
  onBrowse: () => void;
  onFiles: (files: LocalFile[]) => void;
  phone?: boolean;
  /** It takes one file, not several. */
  one?: boolean;
}

export function DropZone({ onBrowse, onFiles, phone, one }: DropZoneProps) {
  const [over, setOver] = useState(false);
  const drags = isWeb && !phone;
  const many = one ? { files: 'file', yours: 'the file', browse: 'choose file', limit: 'PDF, JPG or PNG (max 10 MB)' } : { files: 'files', yours: 'your files', browse: 'click to browse', limit: 'PDF, JPG or PNG · up to 10 MB per file · Multiple files allowed' };
  const zone = (
    <Tap label={one ? 'Choose the file to upload' : 'Choose files to upload'} onPress={onBrowse} style={[s.drop, one && s.dropOne, over && s.dropOver]} hoverStyle={s.dropOver}>
      <Icon name={one ? 'upload' : 'cloudUpload'} size={one ? 32 : phone ? 40 : 52} color={L.ink} />
      <Text style={s.dropText}>
        {drags ? `Drag and drop ${many.files} here, or ` : `Choose ${many.yours}: `}
        <Text style={s.dropLink}>{drags ? many.browse : 'tap to browse'}</Text>
      </Text>
      <Text style={s.dropHint}>{many.limit}</Text>
    </Tap>
  );
  if (!isWeb) return zone;
  return createElement(
    'div',
    {
      onDragOver: (e: DragEvent) => {
        e.preventDefault();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        setOver(false);
        onFiles(Array.from(e.dataTransfer?.files ?? []).map(toLocalFile));
      },
    },
    zone,
  );
}

const s = StyleSheet.create({
  drop: { width: '100%', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minHeight: 148, padding: Space.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Maple.borderStrong, borderRadius: Radii.panel, backgroundColor: Maple.canvas },
  dropOne: { minHeight: 132, borderRadius: Radii.control },
  dropOver: { backgroundColor: Maple.blueSelected, borderColor: Maple.blue },
  dropText: { ...TypeScale.body, color: L.navy, textAlign: 'center' },
  dropLink: { fontWeight: '700', color: Maple.blueText },
  dropHint: { ...TypeScale.meta, color: L.body, textAlign: 'center' },
});
