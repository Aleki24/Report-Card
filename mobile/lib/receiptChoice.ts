import { Alert } from 'react-native';
import { feeReceiptUrl } from '@shared/fee-account';

export function chooseReceipt(
    p: { id: string; receiptNumber: string },
    save: (url: string, name: string) => void,
) {
    const filename = 'Receipt_' + p.receiptNumber;
    Alert.alert(
        'Download receipt',
        p.receiptNumber,
        [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Ledger', onPress: () => save(feeReceiptUrl(p.id, 'ledger'), filename + '_ledger.pdf') },
            { text: 'Standard', onPress: () => save(feeReceiptUrl(p.id), filename + '.pdf') },
        ],
        { cancelable: true },
    );
}
