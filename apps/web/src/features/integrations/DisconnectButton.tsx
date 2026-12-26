import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'

interface DisconnectButtonProps {
  verb: 'Disconnect' | 'Remove'
  title: string
  description: string
  onConfirm: () => Promise<unknown>
}

export function DisconnectButton({
  verb,
  title,
  description,
  onConfirm,
}: DisconnectButtonProps) {
  const [confirming, setConfirming] = useState(false)

  return (
    <>
      <Button variant="destructive" onClick={() => setConfirming(true)}>
        {verb}
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={title}
        description={description}
        confirmLabel={verb}
        variant="destructive"
        onConfirm={async () => {
          await onConfirm()
        }}
      />
    </>
  )
}
