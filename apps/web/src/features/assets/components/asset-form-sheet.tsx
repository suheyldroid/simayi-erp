import { useId, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { t } from '@/lib/i18n'
import { organizationCacheScope } from '@/lib/tenant'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import {
  errorMessage,
  assetApi,
  invalidateAssetOrganizationCaches,
} from '../api'
import {
  MAX_ASSET_FIELDS,
  AssetModel,
  assetFieldKeyPattern,
  uniqueAssetFieldKey,
  type Asset,
  type AssetCatalogInput,
  type AssetField,
  type AssetFieldMode,
  type AssetFieldType,
} from '../model'

type EditableField = AssetField & {
  id: string
  origin: 'existing' | 'new'
}

type SimpleTracking = 'unique' | 'quantity'

type SimpleShape =
  | { kind: 'unique'; field: AssetField }
  | { kind: 'quantity'; field: AssetField | null }

/**
 * Only the two simplified shapes are recognized as simple cards. Anything
 * else stays in the advanced field editor and is never converted silently.
 */
function recognizeSimple(fields: AssetField[]): SimpleShape | null {
  if (fields.length === 0) return { kind: 'quantity', field: null }
  if (fields.length !== 1) return null
  const field = fields[0]
  if (!field) return null
  if (field.mode === 'identity') {
    return field.type === 'text' &&
      field.required &&
      field.active &&
      field.options.length === 0
      ? { kind: 'unique', field }
      : null
  }
  return field.type === 'select' &&
    field.required &&
    field.active &&
    field.mode === 'variant'
    ? { kind: 'quantity', field }
    : null
}

const CANONICAL_IDENTITY_KEY = 'seri-no'

function editableFields(asset: Asset | null): EditableField[] {
  return (asset?.fields ?? []).map((field) => ({
    ...field,
    options: [...field.options],
    id: `existing-${field.key}`,
    origin: 'existing' as const,
  }))
}

export function AssetFormSheet({
  asset,
  onClose,
}: {
  asset: Asset | null
  onClose: () => void
}) {
  const formId = useId()
  const client = useQueryClient()
  const nextFieldId = useRef(0)
  const editing = asset !== null
  const hasStock = asset?.hasStock === true
  const originalFields = asset?.fields ?? []
  const simpleShape = asset === null ? null : recognizeSimple(asset.fields)
  const simpleForm = asset === null || simpleShape !== null
  const existingIdentity =
    simpleShape !== null && simpleShape.kind === 'unique'
      ? simpleShape.field
      : null
  const existingVariant =
    simpleShape !== null && simpleShape.kind === 'quantity'
      ? simpleShape.field
      : null
  const identityLabel =
    existingIdentity?.label ?? t('operations:assets.form.simple.identityLabel')
  const identityKey = existingIdentity?.key ?? CANONICAL_IDENTITY_KEY
  const trackingLocked = editing && hasStock
  const lockedOptionsCount = existingVariant?.options.length ?? 0
  const [name, setName] = useState(asset?.name ?? '')
  const [description, setDescription] = useState(asset?.description ?? '')
  const [fields, setFields] = useState<EditableField[]>(() =>
    editableFields(asset)
  )
  const [tracking, setTracking] = useState<SimpleTracking>(
    simpleShape?.kind ?? 'unique'
  )
  const [attributeEnabled, setAttributeEnabled] = useState(
    existingVariant !== null
  )
  const [attributeLabel, setAttributeLabel] = useState(
    existingVariant?.label ?? ''
  )
  const [attributeOptions, setAttributeOptions] = useState<string[]>(() =>
    existingVariant !== null ? [...existingVariant.options] : ['']
  )
  const [validationError, setValidationError] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: (input: {
      body: AssetCatalogInput
      uuid?: string
      version?: number
      organizationScope: string
    }) =>
      input.uuid !== undefined && input.version !== undefined
        ? assetApi.update(input.uuid, {
            ...input.body,
            version: input.version,
          })
        : assetApi.create(input.body),
    onSuccess: async (_saved, input) => {
      await invalidateAssetOrganizationCaches(client, input.organizationScope)
      toast.success(
        editing
          ? t('operations:assets.form.updated')
          : t('operations:assets.form.created')
      )
      onClose()
    },
  })
  const pending = save.isPending

  function updateField(
    id: string,
    update: (field: EditableField) => EditableField
  ) {
    setFields((current) =>
      current.map((field) => (field.id === id ? update(field) : field))
    )
    setValidationError(null)
  }

  function changeLabel(id: string, label: string) {
    setFields((current) => {
      const taken = current
        .filter((field) => field.id !== id)
        .map((field) => field.key)
      return current.map((field) => {
        if (field.id !== id) return field
        if (field.origin === 'existing') return { ...field, label }
        return {
          ...field,
          label,
          key: uniqueAssetFieldKey(label, taken),
        }
      })
    })
    setValidationError(null)
  }

  function addField() {
    if (fields.length >= MAX_ASSET_FIELDS) return
    const id = `new-${nextFieldId.current++}`
    setFields((current) => {
      const taken = current.map((field) => field.key)
      return [
        ...current,
        {
          id,
          origin: 'new',
          key: uniqueAssetFieldKey('', taken),
          label: '',
          type: 'text',
          mode: 'variant',
          required: false,
          options: [],
          active: true,
        },
      ]
    })
    setValidationError(null)
  }

  function removeField(field: EditableField) {
    if (hasStock && field.origin === 'existing') return
    setFields((current) => current.filter((item) => item.id !== field.id))
    setValidationError(null)
  }

  function changeType(field: EditableField, type: AssetFieldType) {
    updateField(field.id, (current) => ({
      ...current,
      type,
      options:
        type === 'select'
          ? current.options.length > 0
            ? current.options
            : ['']
          : current.options,
    }))
  }

  function changeMode(field: EditableField, mode: AssetFieldMode) {
    updateField(field.id, (current) => ({
      ...current,
      mode,
      required: mode === 'identity' ? true : false,
      active: mode === 'identity' ? true : current.active,
    }))
  }

  function originalField(field: EditableField) {
    if (field.origin !== 'existing') return undefined
    return originalFields.find((item) => item.key === field.key)
  }

  function lockedFieldOptionsCount(field: EditableField) {
    if (field.origin !== 'existing' || field.type !== 'select') return 0
    const original = originalField(field)
    return original?.type === 'select' ? original.options.length : 0
  }

  function validate(): string | null {
    if (fields.length > MAX_ASSET_FIELDS)
      return t('operations:assets.form.errors.maxFields', {
        max: MAX_ASSET_FIELDS,
      })
    const seen = new Set<string>()
    for (let index = 0; index < fields.length; index += 1) {
      const field = fields[index]
      if (!field) continue
      const label = field.label.trim()
      if (!label)
        return t('operations:assets.form.errors.labelRequired', {
          index: index + 1,
        })
      if (!assetFieldKeyPattern.test(field.key))
        return t('operations:assets.form.errors.keyInvalid', {
          index: index + 1,
        })
      if (seen.has(field.key))
        return t('operations:assets.form.errors.duplicateKey', {
          key: field.key,
        })
      seen.add(field.key)
      if (field.mode === 'identity' && (!field.required || !field.active))
        return t('operations:assets.form.errors.identityRequired', { label })
      if (field.type === 'select') {
        const options = field.options.map((option) => option.trim())
        if (options.length === 0)
          return t('operations:assets.form.errors.selectOptions', { label })
        if (options.some((option) => option === ''))
          return t('operations:assets.form.errors.optionEmpty', { label })
        if (new Set(options).size !== options.length)
          return t('operations:assets.form.errors.duplicateOption', { label })
      }
      const original = originalField(field)
      if (
        original?.type === 'select' &&
        field.type === 'select' &&
        original.options.length > 0
      ) {
        const options = field.options.map((option) => option.trim())
        const requiredOptions = original.options.map((option) => option.trim())
        if (
          options.length < requiredOptions.length ||
          requiredOptions.some(
            (option, optionIndex) => options[optionIndex] !== option
          )
        )
          return t('operations:assets.form.errors.lockedOption', {
            label,
          })
      }
      if (hasStock) {
        if (original) {
          if (field.type !== original.type)
            return t('operations:assets.form.errors.lockedType', { label })
          if (field.mode !== original.mode)
            return t('operations:assets.form.errors.lockedMode', { label })
          if (field.required !== original.required)
            return t('operations:assets.form.errors.lockedRequired', { label })
          if (original.mode === 'identity' && field.active !== true)
            return t('operations:assets.form.errors.lockedIdentity', {
              label,
            })
        } else if (field.origin === 'new') {
          if (field.mode !== 'variant' || field.required)
            return t('operations:assets.form.errors.newFieldLocked', {
              label,
            })
        }
      }
    }
    if (hasStock) {
      for (const original of originalFields) {
        if (!fields.some((field) => field.key === original.key))
          return t('operations:assets.form.errors.lockedExistingRemoved', {
            label: original.label,
          })
      }
    }
    return null
  }

  function simpleFieldInputs() {
    if (tracking === 'unique') {
      return [
        {
          key: identityKey,
          label: identityLabel.trim(),
          type: 'text' as const,
          mode: 'identity' as const,
          required: true,
          options: [],
          active: true,
        },
      ]
    }
    if (!attributeEnabled) return []
    const label = attributeLabel.trim()
    return [
      {
        key: existingVariant?.key ?? uniqueAssetFieldKey(label, []),
        label,
        type: 'select' as const,
        mode: 'variant' as const,
        required: true,
        options: attributeOptions.map((option) => option.trim()),
        active: true,
      },
    ]
  }

  function validateSimple(): string | null {
    if (tracking !== 'quantity' || !attributeEnabled) return null
    const label = attributeLabel.trim()
    if (label === '')
      return t('operations:assets.form.simple.attributeLabelRequired')
    const options = attributeOptions.map((option) => option.trim())
    if (options.length === 0)
      return t('operations:assets.form.errors.selectOptions', { label })
    if (options.some((option) => option === ''))
      return t('operations:assets.form.errors.optionEmpty', { label })
    if (new Set(options).size !== options.length)
      return t('operations:assets.form.errors.duplicateOption', { label })
    if (existingVariant !== null && existingVariant.options.length > 0) {
      const requiredOptions = existingVariant.options.map((option) =>
        option.trim()
      )
      if (
        options.length < requiredOptions.length ||
        requiredOptions.some(
          (option, optionIndex) => options[optionIndex] !== option
        )
      )
        return t('operations:assets.form.errors.lockedOption', { label })
    }
    return null
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const validation = simpleForm ? validateSimple() : validate()
    if (validation !== null) {
      setValidationError(validation)
      return
    }
    const parsed = AssetModel.catalogInput.safeParse({
      name,
      description,
      fields: simpleForm
        ? simpleFieldInputs()
        : fields.map((field) => ({
            key: field.key,
            label: field.label.trim(),
            type: field.type,
            mode: field.mode,
            required: field.mode === 'identity' ? true : field.required,
            options:
              field.type === 'select'
                ? field.options.map((option) => option.trim())
                : [],
            active: field.mode === 'identity' ? true : field.active,
          })),
    })
    if (!parsed.success) {
      setValidationError(errorMessage(parsed.error))
      return
    }
    setValidationError(null)
    save.mutate({
      body: parsed.data,
      uuid: asset?.uuid,
      version: asset?.version,
      organizationScope: organizationCacheScope(),
    })
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <SheetContent
        className='w-full gap-0 sm:max-w-3xl'
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (pending) event.preventDefault()
        }}
      >
        <SheetHeader>
          <SheetTitle>
            {editing
              ? t('operations:assets.form.editTitle')
              : t('operations:assets.form.createTitle')}
          </SheetTitle>
          <SheetDescription>
            {simpleForm
              ? t('operations:assets.form.simple.description')
              : t('operations:assets.form.description')}
          </SheetDescription>
        </SheetHeader>
        <form className='flex min-h-0 flex-1 flex-col' onSubmit={submit}>
          <div className='min-h-0 flex-1 overflow-y-auto p-4 sm:p-6'>
            <fieldset disabled={pending} className='space-y-5'>
              <div className='space-y-2'>
                <Label htmlFor={`${formId}-name`}>
                  {t('operations:assets.form.name')}
                </Label>
                <Input
                  id={`${formId}-name`}
                  name='name'
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value)
                    setValidationError(null)
                  }}
                  maxLength={120}
                  required
                  placeholder={t('operations:assets.form.namePlaceholder')}
                />
              </div>
              <div className='space-y-2'>
                <Label htmlFor={`${formId}-description`}>
                  {t('operations:assets.form.descriptionLabel')}
                </Label>
                <Textarea
                  id={`${formId}-description`}
                  name='description'
                  value={description}
                  onChange={(event) => {
                    setDescription(event.target.value)
                    setValidationError(null)
                  }}
                  maxLength={500}
                  rows={3}
                  placeholder={t(
                    'operations:assets.form.descriptionPlaceholder'
                  )}
                />
              </div>

              {simpleForm ? (
                <div className='space-y-5'>
                  <div className='space-y-2'>
                    <p className='text-sm font-medium'>
                      {t('operations:assets.form.simple.tracking')}
                    </p>
                    <RadioGroup
                      aria-label={t('operations:assets.form.simple.tracking')}
                      value={tracking}
                      disabled={pending || trackingLocked}
                      onValueChange={(value) => {
                        if (value !== 'unique' && value !== 'quantity') return
                        setTracking(value)
                        setValidationError(null)
                        save.reset()
                      }}
                    >
                      <div className='flex items-start gap-3 border border-border-subtle bg-card p-3'>
                        <RadioGroupItem
                          id={`${formId}-tracking-unique`}
                          value='unique'
                          disabled={pending || trackingLocked}
                        />
                        <div className='space-y-1'>
                          <Label
                            htmlFor={`${formId}-tracking-unique`}
                            className='font-medium'
                          >
                            {t('operations:assets.form.simple.unique')}
                          </Label>
                          <p className='text-xs leading-relaxed text-muted-foreground'>
                            {t('operations:assets.form.simple.uniqueHint')}
                          </p>
                        </div>
                      </div>
                      <div className='flex items-start gap-3 border border-border-subtle bg-card p-3'>
                        <RadioGroupItem
                          id={`${formId}-tracking-quantity`}
                          value='quantity'
                          disabled={pending || trackingLocked}
                        />
                        <div className='space-y-1'>
                          <Label
                            htmlFor={`${formId}-tracking-quantity`}
                            className='font-medium'
                          >
                            {t('operations:assets.form.simple.quantity')}
                          </Label>
                          <p className='text-xs leading-relaxed text-muted-foreground'>
                            {t('operations:assets.form.simple.quantityHint')}
                          </p>
                        </div>
                      </div>
                    </RadioGroup>
                    {trackingLocked && (
                      <p className='text-xs text-muted-foreground'>
                        {t('operations:assets.form.simple.trackingLockedHint')}
                      </p>
                    )}
                  </div>

                  {tracking === 'unique' ? (
                    <div className='space-y-1.5 border border-border-subtle bg-card p-4'>
                      <div className='flex flex-wrap items-center gap-2 text-sm'>
                        <span className='text-muted-foreground'>
                          {t('operations:assets.form.simple.identityField')}:
                        </span>
                        <span className='font-medium'>{identityLabel}</span>
                        <code className='text-xs text-muted-foreground'>
                          {identityKey}
                        </code>
                      </div>
                      <p className='text-xs leading-relaxed text-muted-foreground'>
                        {t('operations:assets.form.simple.identityFieldHint')}
                      </p>
                    </div>
                  ) : (
                    <div className='space-y-4 border border-border-subtle bg-card p-4'>
                      <div className='flex items-start gap-3'>
                        <Checkbox
                          id={`${formId}-attribute-enabled`}
                          checked={attributeEnabled}
                          disabled={pending || trackingLocked}
                          aria-describedby={`${formId}-attribute-hint`}
                          onCheckedChange={(checked) => {
                            const enabled = checked === true
                            setAttributeEnabled(enabled)
                            if (enabled && attributeOptions.length === 0)
                              setAttributeOptions([''])
                            setValidationError(null)
                            save.reset()
                          }}
                        />
                        <div className='space-y-1'>
                          <Label
                            htmlFor={`${formId}-attribute-enabled`}
                            className='font-medium font-normal'
                          >
                            {t('operations:assets.form.simple.attributeToggle')}
                          </Label>
                          <p
                            id={`${formId}-attribute-hint`}
                            className='text-xs leading-relaxed text-muted-foreground'
                          >
                            {t(
                              !trackingLocked
                                ? 'operations:assets.form.simple.attributeHint'
                                : existingVariant === null
                                  ? 'operations:assets.form.simple.attributeCannotAddHint'
                                  : 'operations:assets.form.simple.attributeLockedHint'
                            )}
                          </p>
                        </div>
                      </div>
                      {attributeEnabled && (
                        <div className='space-y-4'>
                          <div className='space-y-2'>
                            <Label htmlFor={`${formId}-attribute-label`}>
                              {t(
                                'operations:assets.form.simple.attributeLabel'
                              )}
                            </Label>
                            <Input
                              id={`${formId}-attribute-label`}
                              name='attributeLabel'
                              value={attributeLabel}
                              onChange={(event) => {
                                setAttributeLabel(event.target.value)
                                setValidationError(null)
                                save.reset()
                              }}
                              maxLength={120}
                              placeholder={t(
                                'operations:assets.form.simple.attributeLabelPlaceholder'
                              )}
                              required={attributeEnabled}
                            />
                          </div>
                          <div className='space-y-2'>
                            <p className='text-xs font-medium text-muted-foreground'>
                              {t(
                                'operations:assets.form.simple.attributeOptions'
                              )}
                            </p>
                            {lockedOptionsCount > 0 && (
                              <p className='text-xs text-muted-foreground'>
                                {t(
                                  'operations:assets.form.simple.attributeOptionsLockedHint'
                                )}
                              </p>
                            )}
                            <div className='space-y-2'>
                              {attributeOptions.map((option, optionIndex) => {
                                const locked = optionIndex < lockedOptionsCount
                                const optionLabel =
                                  attributeLabel.trim() ||
                                  t('operations:assets.form.untitledField', {
                                    index: 1,
                                  })
                                return (
                                  <div
                                    key={optionIndex}
                                    className='flex items-center gap-2'
                                  >
                                    <Input
                                      aria-label={t(
                                        'operations:assets.form.optionLabel',
                                        {
                                          field: optionLabel,
                                          index: optionIndex + 1,
                                        }
                                      )}
                                      value={option}
                                      disabled={pending}
                                      readOnly={locked}
                                      aria-readonly={locked || undefined}
                                      className={
                                        locked
                                          ? 'bg-muted/40 text-muted-foreground'
                                          : undefined
                                      }
                                      onChange={(event) => {
                                        const next = event.target.value
                                        setAttributeOptions((current) =>
                                          current.map((item, currentIndex) =>
                                            currentIndex === optionIndex
                                              ? next
                                              : item
                                          )
                                        )
                                        setValidationError(null)
                                        save.reset()
                                      }}
                                      maxLength={100}
                                      placeholder={t(
                                        'operations:assets.form.optionPlaceholder'
                                      )}
                                    />
                                    {!locked && (
                                      <Button
                                        type='button'
                                        variant='ghost'
                                        size='sm'
                                        disabled={pending}
                                        onClick={() => {
                                          setAttributeOptions((current) =>
                                            current.filter(
                                              (_, currentIndex) =>
                                                currentIndex !== optionIndex
                                            )
                                          )
                                          setValidationError(null)
                                          save.reset()
                                        }}
                                      >
                                        {t(
                                          'operations:assets.form.removeOption'
                                        )}
                                      </Button>
                                    )}
                                  </div>
                                )
                              })}
                            </div>
                            <Button
                              type='button'
                              variant='outline'
                              size='sm'
                              disabled={pending}
                              onClick={() => {
                                setAttributeOptions((current) => [
                                  ...current,
                                  '',
                                ])
                                setValidationError(null)
                                save.reset()
                              }}
                            >
                              {t('operations:assets.form.addOption')}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className='space-y-3'>
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <div className='space-y-1'>
                      <p className='text-sm font-medium'>
                        {t('operations:assets.form.fieldsTitle')}
                      </p>
                      <p className='text-xs text-muted-foreground'>
                        {t('operations:assets.form.fieldCount', {
                          count: fields.length,
                          max: MAX_ASSET_FIELDS,
                        })}
                      </p>
                    </div>
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      disabled={pending || fields.length >= MAX_ASSET_FIELDS}
                      onClick={addField}
                    >
                      {t('operations:assets.form.addField')}
                    </Button>
                  </div>
                  <p className='text-xs leading-relaxed text-muted-foreground'>
                    {t('operations:assets.form.fieldsHint', {
                      max: MAX_ASSET_FIELDS,
                    })}
                  </p>
                  {hasStock && (
                    <p className='border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-xs leading-relaxed text-status-warning'>
                      {t('operations:assets.form.lockedNotice')}
                    </p>
                  )}
                  {fields.length === 0 ? (
                    <p className='border border-dashed border-border p-4 text-sm text-muted-foreground'>
                      {t('operations:assets.form.fieldsEmpty')}
                    </p>
                  ) : (
                    <div className='space-y-4'>
                      {fields.map((field, index) => {
                        const original = originalField(field)
                        const typeLocked =
                          hasStock && field.origin === 'existing'
                        const modeLocked = hasStock
                        const requiredLocked =
                          field.mode === 'identity' || hasStock
                        const activeLocked = field.mode === 'identity'
                        const removable = !hasStock || field.origin === 'new'
                        const lockedCount = lockedFieldOptionsCount(field)
                        const labelId = `${formId}-${field.id}-label`
                        const typeId = `${formId}-${field.id}-type`
                        const modeId = `${formId}-${field.id}-mode`
                        const requiredId = `${formId}-${field.id}-required`
                        const activeId = `${formId}-${field.id}-active`
                        return (
                          <div
                            key={field.id}
                            className='space-y-4 border border-border-subtle bg-card p-4'
                          >
                            <div className='flex flex-wrap items-start justify-between gap-2'>
                              <div className='space-y-1'>
                                <p className='text-sm font-medium'>
                                  {t('operations:assets.form.fieldHeading', {
                                    index: index + 1,
                                  })}
                                </p>
                                <p className='text-xs text-muted-foreground'>
                                  {t('operations:assets.form.fieldKeyLabel')}:{' '}
                                  <code className='text-foreground'>
                                    {field.key}
                                  </code>
                                </p>
                              </div>
                              {removable && (
                                <Button
                                  type='button'
                                  variant='ghost'
                                  size='sm'
                                  disabled={pending}
                                  onClick={() => removeField(field)}
                                >
                                  {t('operations:assets.form.removeField')}
                                </Button>
                              )}
                            </div>

                            <div className='grid gap-4 sm:grid-cols-2'>
                              <div className='space-y-2'>
                                <Label htmlFor={labelId}>
                                  {t('operations:assets.form.fieldLabel')}
                                </Label>
                                <Input
                                  id={labelId}
                                  name={`field-${field.id}-label`}
                                  value={field.label}
                                  onChange={(event) =>
                                    changeLabel(field.id, event.target.value)
                                  }
                                  maxLength={120}
                                  placeholder={t(
                                    'operations:assets.form.fieldLabelPlaceholder'
                                  )}
                                  required
                                />
                              </div>
                              <div className='space-y-2'>
                                <Label htmlFor={typeId}>
                                  {t('operations:assets.form.fieldType')}
                                </Label>
                                <Select
                                  value={field.type}
                                  disabled={pending || typeLocked}
                                  onValueChange={(value) => {
                                    if (
                                      value === 'text' ||
                                      value === 'number' ||
                                      value === 'date' ||
                                      value === 'select'
                                    )
                                      changeType(field, value)
                                  }}
                                >
                                  <SelectTrigger id={typeId} className='w-full'>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value='text'>
                                      {t('operations:assets.fields.types.text')}
                                    </SelectItem>
                                    <SelectItem value='number'>
                                      {t(
                                        'operations:assets.fields.types.number'
                                      )}
                                    </SelectItem>
                                    <SelectItem value='date'>
                                      {t('operations:assets.fields.types.date')}
                                    </SelectItem>
                                    <SelectItem value='select'>
                                      {t(
                                        'operations:assets.fields.types.select'
                                      )}
                                    </SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className='space-y-2'>
                                <Label htmlFor={modeId}>
                                  {t('operations:assets.form.fieldMode')}
                                </Label>
                                <Select
                                  value={field.mode}
                                  disabled={pending || modeLocked}
                                  onValueChange={(value) => {
                                    if (
                                      value === 'variant' ||
                                      value === 'identity'
                                    )
                                      changeMode(field, value)
                                  }}
                                >
                                  <SelectTrigger id={modeId} className='w-full'>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value='variant'>
                                      {t(
                                        'operations:assets.fields.modes.variant'
                                      )}
                                    </SelectItem>
                                    <SelectItem value='identity'>
                                      {t(
                                        'operations:assets.fields.modes.identity'
                                      )}
                                    </SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className='flex flex-wrap items-center gap-x-6 gap-y-3 pt-1 sm:pt-7'>
                                <div className='flex items-start gap-2'>
                                  <Checkbox
                                    id={requiredId}
                                    checked={
                                      field.mode === 'identity'
                                        ? true
                                        : field.required
                                    }
                                    disabled={pending || requiredLocked}
                                    onCheckedChange={(checked) =>
                                      updateField(field.id, (current) => ({
                                        ...current,
                                        required: checked === true,
                                      }))
                                    }
                                  />
                                  <div className='space-y-0.5'>
                                    <Label
                                      htmlFor={requiredId}
                                      className='font-normal'
                                    >
                                      {t(
                                        'operations:assets.form.fieldRequired'
                                      )}
                                    </Label>
                                    {field.mode === 'identity' && (
                                      <p className='text-xs text-muted-foreground'>
                                        {t(
                                          'operations:assets.form.identityRequiredHint'
                                        )}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                <div className='flex items-start gap-2'>
                                  <Checkbox
                                    id={activeId}
                                    checked={
                                      field.mode === 'identity'
                                        ? true
                                        : field.active
                                    }
                                    disabled={pending || activeLocked}
                                    onCheckedChange={(checked) =>
                                      updateField(field.id, (current) => ({
                                        ...current,
                                        active: checked === true,
                                      }))
                                    }
                                  />
                                  <Label
                                    htmlFor={activeId}
                                    className='font-normal'
                                  >
                                    {t('operations:assets.form.fieldActive')}
                                  </Label>
                                </div>
                              </div>
                            </div>

                            {field.type === 'select' && (
                              <div className='space-y-2'>
                                <p className='text-xs font-medium text-muted-foreground'>
                                  {t('operations:assets.form.fieldOptions')}
                                </p>
                                {lockedCount > 0 && (
                                  <p className='text-xs text-muted-foreground'>
                                    {t(
                                      'operations:assets.form.lockedOptionsHint'
                                    )}
                                  </p>
                                )}
                                <div className='space-y-2'>
                                  {field.options.length === 0 && (
                                    <p className='text-xs text-muted-foreground'>
                                      {t('operations:assets.form.noOptions')}
                                    </p>
                                  )}
                                  {field.options.map((option, optionIndex) => {
                                    const locked = optionIndex < lockedCount
                                    const optionLabel =
                                      field.label.trim() ||
                                      t(
                                        'operations:assets.form.untitledField',
                                        {
                                          index: index + 1,
                                        }
                                      )
                                    return (
                                      <div
                                        key={optionIndex}
                                        className='flex items-center gap-2'
                                      >
                                        <Input
                                          aria-label={t(
                                            'operations:assets.form.optionLabel',
                                            {
                                              field: optionLabel,
                                              index: optionIndex + 1,
                                            }
                                          )}
                                          value={option}
                                          disabled={pending}
                                          readOnly={locked}
                                          aria-readonly={locked || undefined}
                                          className={
                                            locked
                                              ? 'bg-muted/40 text-muted-foreground'
                                              : undefined
                                          }
                                          onChange={(event) => {
                                            const next = event.target.value
                                            updateField(
                                              field.id,
                                              (current) => ({
                                                ...current,
                                                options: current.options.map(
                                                  (item, currentIndex) =>
                                                    currentIndex === optionIndex
                                                      ? next
                                                      : item
                                                ),
                                              })
                                            )
                                          }}
                                          maxLength={100}
                                          placeholder={t(
                                            'operations:assets.form.optionPlaceholder'
                                          )}
                                        />
                                        {!locked && (
                                          <Button
                                            type='button'
                                            variant='ghost'
                                            size='sm'
                                            disabled={pending}
                                            onClick={() =>
                                              updateField(
                                                field.id,
                                                (current) => ({
                                                  ...current,
                                                  options:
                                                    current.options.filter(
                                                      (_, currentIndex) =>
                                                        currentIndex !==
                                                        optionIndex
                                                    ),
                                                })
                                              )
                                            }
                                          >
                                            {t(
                                              'operations:assets.form.removeOption'
                                            )}
                                          </Button>
                                        )}
                                      </div>
                                    )
                                  })}
                                </div>
                                <Button
                                  type='button'
                                  variant='outline'
                                  size='sm'
                                  disabled={pending}
                                  onClick={() =>
                                    updateField(field.id, (current) => ({
                                      ...current,
                                      options: [...current.options, ''],
                                    }))
                                  }
                                >
                                  {t('operations:assets.form.addOption')}
                                </Button>
                              </div>
                            )}

                            {hasStock && field.origin === 'existing' && (
                              <p className='text-xs text-muted-foreground'>
                                {t('operations:assets.form.lockedFieldHint', {
                                  label: original?.label ?? field.label,
                                })}
                              </p>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </fieldset>
            {validationError !== null || save.error !== null ? (
              <p role='alert' className='mt-4 text-sm text-destructive'>
                {validationError ?? errorMessage(save.error)}
              </p>
            ) : null}
          </div>
          <SheetFooter>
            <Button
              type='button'
              variant='outline'
              disabled={pending}
              onClick={onClose}
            >
              {t('operations:common.cancel')}
            </Button>
            <Button type='submit' disabled={pending}>
              {pending
                ? t('operations:common.saving')
                : editing
                  ? t('operations:assets.form.saveSubmit')
                  : t('operations:assets.form.createSubmit')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
