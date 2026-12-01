import { Modal, Button } from "flowbite-react";
import { HiCheck, HiExclamation, HiX } from "react-icons/hi";

interface ResetConfirmationModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
}

// Keep these lists in sync with DELETE /api/draftpicks and DraftStore.resetDraft
const CLEARED = [
    "Every draft pick on the draft board",
    "All player scores, in every playoff round",
    "Team budgets, back to their starting amount",
    "The draft's finished status, so the draft reopens",
];

const KEPT = [
    "Teams and the budget setting",
    "NFL players and playoff teams",
    "Scoring rules",
    "User accounts and permissions",
    "Past seasons in History",
];

export default function ResetConfirmationModal({
    isOpen,
    onClose,
    onConfirm,
}: ResetConfirmationModalProps) {
    return (
        <Modal show={isOpen} size="lg" onClose={onClose} popup>
            <Modal.Header />
            <Modal.Body>
                <div className="space-y-5">
                    <div className="text-center">
                        <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-red-100">
                            <HiExclamation className="size-7 text-red-600" />
                        </div>
                        <h3 className="text-xl font-bold text-gray-900 dark:text-white">
                            Reset the draft and scores?
                        </h3>
                        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                            Use this to start this season&apos;s draft over. It can&apos;t be undone.
                        </p>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                            <p className="mb-2 text-sm font-semibold text-red-800">This clears</p>
                            <ul className="space-y-1.5 text-sm text-red-900">
                                {CLEARED.map((item) => (
                                    <li key={item} className="flex gap-2">
                                        <HiX className="mt-0.5 size-4 shrink-0 text-red-600" />
                                        {item}
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
                            <p className="mb-2 text-sm font-semibold text-gray-800">This keeps</p>
                            <ul className="space-y-1.5 text-sm text-gray-700">
                                {KEPT.map((item) => (
                                    <li key={item} className="flex gap-2">
                                        <HiCheck className="mt-0.5 size-4 shrink-0 text-green-600" />
                                        {item}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>

                    <div className="flex justify-center gap-4">
                        <Button color="gray" onClick={onClose}>
                            Cancel
                        </Button>
                        <Button color="failure" onClick={onConfirm}>
                            Reset draft &amp; scores
                        </Button>
                    </div>
                </div>
            </Modal.Body>
        </Modal>
    );
}
