import Text from '../../Typography/Text';
import { useResponsiveStyles } from '../../../hooks/useResponsiveStyles';
import { Pressable, StyleSheet, View } from 'react-native';

type Props = { currentCount: number; recordCount: number; onOpenCautions?: () => void };

export default function MedicationSummary({ currentCount, recordCount, onOpenCautions }: Props) {
  const styles = useResponsiveStyles(baseStyles);
  return (
    <View style={styles.summary}>
      <View style={styles.card}>
        <Text style={styles.count}>{currentCount}개</Text><Text style={styles.label}>복용 중</Text>
      </View>
      <Pressable disabled={!onOpenCautions} accessibilityRole={onOpenCautions ? 'button' : undefined}
        accessibilityLabel={onOpenCautions ? '복용 카드에서 주의 정보 확인' : '복용 주의 미확인'}
        onPress={onOpenCautions} style={[styles.card, styles.highlightedCard]}>
        <Text style={styles.status}>{onOpenCautions ? '카드 확인' : '미확인'}</Text><Text style={styles.label}>복용 주의</Text>
      </Pressable>
      <View style={styles.card}>
        <Text style={styles.count}>{recordCount}개</Text><Text style={styles.label}>복용 기록</Text>
      </View>
    </View>
  );
}

const baseStyles = StyleSheet.create({
  summary: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: 16, marginBottom: 26 },
  card: { flex: 1, height: 80, borderWidth: 1, borderColor: '#E1E4E8', borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 3 },
  highlightedCard: { borderColor: '#111111', borderWidth: 1.5 },
  count: { fontSize: 23, color: '#111111' },
  status: { fontSize: 16, color: '#111111' },
  label: { fontSize: 14, color: '#7B8494' },
});
