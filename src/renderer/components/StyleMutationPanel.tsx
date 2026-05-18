import { Loader2 } from 'lucide-react';
import { useState } from 'react';

import {
    MUTATION_KEYS,
    MUTATION_LABELS,
    styleMutations,
    type MutationKey
} from '../../musicEngine/styleMutations';
import { useAppStore } from '@/hooks/useAppStore';
import { Button } from '@/components/ui/button';

export function StyleMutationPanel() {
    const currentProject = useAppStore((state) => state.currentProject);
    const isGenerating = useAppStore((state) => state.isGenerating);
    const sendMutationPrompt = useAppStore((state) => state.sendMutationPrompt);

    const [activeMutation, setActiveMutation] = useState<MutationKey | null>(null);

    const isDisabled = !currentProject || isGenerating;

    const handleMutation = async (key: MutationKey) => {
        setActiveMutation(key);

        try {
            const mutation = styleMutations[key];
            if (mutation) await sendMutationPrompt(mutation);
        } finally {
            setActiveMutation(null);
        }
    };

    return (
        <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                Style
            </span>
            {MUTATION_KEYS.map((key) => {
                const isActive = activeMutation === key;

                return (
                    <Button
                        key={key}
                        variant="secondary"
                        size="sm"
                        disabled={isDisabled}
                        onClick={() => void handleMutation(key)}
                        className="h-7 rounded-md border border-white/8 bg-white/[0.04] px-2.5 text-[11px] font-medium tracking-wide text-foreground/80 hover:bg-white/[0.08] hover:text-foreground disabled:opacity-40"
                    >
                        {isActive ? (
                            <Loader2 className="mr-1 size-3 animate-spin" />
                        ) : null}
                        {MUTATION_LABELS[key]}
                    </Button>
                );
            })}
        </div>
    );
}
