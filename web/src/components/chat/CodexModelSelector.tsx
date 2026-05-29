import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Zap } from 'lucide-react';

import { api } from '../../api/client';
import type { GroupInfo } from '../../types';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

type ReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh';
type ServiceTier = 'default' | 'fast';

interface CodexModelInfo {
  slug: string;
  description?: string;
  default_reasoning_level?: ReasoningEffort;
  supported_reasoning_levels?: Array<
    | ReasoningEffort
    | {
        effort?: ReasoningEffort;
        description?: string;
      }
  >;
  additional_speed_tiers?: string[];
}

interface CodexModelSelectorProps {
  group?: GroupInfo;
  disabled?: boolean;
  onChange: (
    config: {
      codex_model?: string | null;
      codex_reasoning_effort?: ReasoningEffort | null;
      codex_service_tier?: ServiceTier | null;
    },
  ) => Promise<boolean>;
}

const FALLBACK_MODELS: CodexModelInfo[] = [
  {
    slug: 'gpt-5.5',
    description: 'Frontier model for complex coding, research, and real-world work.',
    default_reasoning_level: 'medium',
    supported_reasoning_levels: ['low', 'medium', 'high', 'xhigh'],
    additional_speed_tiers: ['fast'],
  },
  {
    slug: 'gpt-5.4',
    description: 'Strong model for everyday coding.',
    default_reasoning_level: 'medium',
    supported_reasoning_levels: ['low', 'medium', 'high', 'xhigh'],
    additional_speed_tiers: ['fast'],
  },
  {
    slug: 'gpt-5.4-mini',
    description: 'Small, fast, and cost-efficient model for simpler coding tasks.',
    default_reasoning_level: 'medium',
    supported_reasoning_levels: ['low', 'medium', 'high', 'xhigh'],
    additional_speed_tiers: [],
  },
  {
    slug: 'gpt-5.3-codex-spark',
    description: 'Ultra-fast coding model.',
    default_reasoning_level: 'high',
    supported_reasoning_levels: ['low', 'medium', 'high', 'xhigh'],
    additional_speed_tiers: [],
  },
  {
    slug: 'gpt-5.3-codex',
    description: 'Coding-optimized model.',
    default_reasoning_level: 'medium',
    supported_reasoning_levels: ['low', 'medium', 'high', 'xhigh'],
    additional_speed_tiers: [],
  },
];

const REASONING_OPTIONS: Array<{
  value: 'auto' | ReasoningEffort;
  label: string;
  description: string;
}> = [
  { value: 'auto', label: '智能', description: '使用模型默认推理强度' },
  { value: 'low', label: '低', description: '更快响应，较少推理' },
  { value: 'medium', label: '中', description: '日常任务的默认平衡' },
  { value: 'high', label: '高', description: '更深入推理' },
  { value: 'xhigh', label: '超高', description: '复杂任务的最高推理档' },
];

function normalizeReasoningLevels(model: CodexModelInfo): ReasoningEffort[] {
  const levels = model.supported_reasoning_levels || [
    'low',
    'medium',
    'high',
    'xhigh',
  ];
  return levels
    .map((level) => (typeof level === 'string' ? level : level.effort))
    .filter((level): level is ReasoningEffort =>
      level === 'low' ||
      level === 'medium' ||
      level === 'high' ||
      level === 'xhigh',
    );
}

function modelDisplayName(slug: string): string {
  if (slug.startsWith('gpt-')) {
    return slug
      .replace(/^gpt-/, '')
      .replace('-codex-spark', ' Spark')
      .replace('-codex', ' Codex')
      .replace('-mini', ' Mini');
  }
  return slug;
}

function modelSortScore(model: CodexModelInfo): number {
  const order = [
    'gpt-5.5',
    'gpt-5.4',
    'gpt-5.4-mini',
    'gpt-5.3-codex-spark',
    'gpt-5.3-codex',
    'gpt-5.2',
  ];
  const index = order.indexOf(model.slug);
  return index === -1 ? order.length : index;
}

export function CodexModelSelector({
  group,
  disabled,
  onChange,
}: CodexModelSelectorProps) {
  const [models, setModels] = useState<CodexModelInfo[]>(FALLBACK_MODELS);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get<{ models: CodexModelInfo[] }>('/api/codex/models')
      .then((data) => {
        if (!active || !Array.isArray(data.models)) return;
        const filtered = data.models
          .filter((model) => model.slug && model.slug !== 'codex-auto-review')
          .sort((left, right) => modelSortScore(left) - modelSortScore(right));
        if (filtered.length > 0) setModels(filtered);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const selectedModelSlug = group?.codex_model || models[0]?.slug || 'gpt-5.5';
  const selectedModel =
    models.find((model) => model.slug === selectedModelSlug) || models[0];
  const selectedReasoning = group?.codex_reasoning_effort || 'auto';
  const selectedServiceTier: ServiceTier =
    group?.codex_service_tier === 'fast' ? 'fast' : 'default';
  const supportedReasoning = useMemo(
    () => new Set(normalizeReasoningLevels(selectedModel)),
    [selectedModel],
  );
  const supportsFast = selectedModel?.additional_speed_tiers?.includes('fast');
  const selectedReasoningLabel =
    REASONING_OPTIONS.find((option) => option.value === selectedReasoning)
      ?.label || '智能';
  const serviceLabel = selectedServiceTier === 'fast' ? ' 快' : '';

  const update = async (config: Parameters<typeof onChange>[0]) => {
    if (saving) return;
    setSaving(true);
    try {
      await onChange(config);
    } finally {
      setSaving(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={disabled || saving || !group}
          className="ml-1 flex h-9 max-w-[10rem] items-center gap-1.5 rounded-full bg-muted px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted/80 disabled:opacity-50"
          aria-label="选择 Codex 模型"
          title="选择 Codex 模型"
        >
          <Zap className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate">
            {modelDisplayName(selectedModelSlug)} {selectedReasoningLabel}
            {serviceLabel}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side="top"
        className="w-72 rounded-2xl p-2"
      >
        <DropdownMenuLabel>推理强度</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={selectedReasoning}
          onValueChange={(value) => {
            update({
              codex_reasoning_effort:
                value === 'auto' ? null : (value as ReasoningEffort),
            });
          }}
        >
          {REASONING_OPTIONS.map((option) => {
            const allowed =
              option.value === 'auto' ||
              supportedReasoning.has(option.value as ReasoningEffort);
            return (
              <DropdownMenuRadioItem
                key={option.value}
                value={option.value}
                disabled={!allowed || saving}
                className="items-start py-2"
              >
                <span>
                  <span className="block font-medium">{option.label}</span>
                  <span className="block text-xs text-muted-foreground">
                    {option.description}
                  </span>
                </span>
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>

        <DropdownMenuSeparator />

        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="py-2">
            <Zap className="h-4 w-4" />
            <span>模型</span>
            <span className="ml-auto text-xs text-muted-foreground">
              {modelDisplayName(selectedModelSlug)}
            </span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-72">
            <DropdownMenuRadioGroup
              value={selectedModelSlug}
              onValueChange={(value) => {
                const nextModel = models.find((model) => model.slug === value);
                update({
                  codex_model: value,
                  codex_service_tier:
                    nextModel?.additional_speed_tiers?.includes('fast')
                      ? selectedServiceTier
                      : null,
                });
              }}
            >
              {models.map((model) => (
                <DropdownMenuRadioItem
                  key={model.slug}
                  value={model.slug}
                  disabled={saving}
                  className="items-start py-2"
                >
                  <span>
                    <span className="block font-medium">
                      {modelDisplayName(model.slug)}
                    </span>
                    {model.description && (
                      <span className="block text-xs text-muted-foreground">
                        {model.description}
                      </span>
                    )}
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>

        <DropdownMenuSub>
          <DropdownMenuSubTrigger disabled={!supportsFast} className="py-2">
            <span>速度</span>
            <span className="ml-auto text-xs text-muted-foreground">
              {selectedServiceTier === 'fast' ? '快速' : '标准'}
            </span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-44">
            <DropdownMenuRadioGroup
              value={selectedServiceTier}
              onValueChange={(value) => {
                update({ codex_service_tier: value as ServiceTier });
              }}
            >
              <DropdownMenuRadioItem value="default" disabled={saving}>
                标准
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem
                value="fast"
                disabled={!supportsFast || saving}
              >
                快速
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
