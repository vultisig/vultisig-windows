import {
  Account,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAccount,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TokenAccountNotFoundError,
  TokenInstruction,
} from '@solana/spl-token'
import { PublicKey, SystemProgram } from '@solana/web3.js'
import { TW } from '@trustwallet/wallet-core'
import { Chain } from '@vultisig/core-chain/Chain'
import { Coin, CoinKey } from '@vultisig/core-chain/coin/Coin'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  findAtaRecipient,
  parseTokenInstruction,
} from './parseTokenInstruction'

vi.mock('@solana/spl-token', async importOriginal => ({
  ...(await importOriginal<typeof import('@solana/spl-token')>()),
  getAccount: vi.fn(),
}))

const publicKeyFromSeed = (seed: number) =>
  new PublicKey(new Uint8Array(32).fill(seed))

const staticKeys = [publicKeyFromSeed(1), publicKeyFromSeed(2)]
const loadedKeys = [
  ASSOCIATED_TOKEN_PROGRAM_ID,
  publicKeyFromSeed(3),
  publicKeyFromSeed(4),
]
const keys = [...staticKeys, ...loadedKeys]

const txWithInstructions = (
  instructions: TW.Solana.Proto.RawMessage.IInstruction[]
): TW.Solana.Proto.RawMessage.IMessageLegacy => ({
  accountKeys: staticKeys.map(key => key.toBase58()),
  instructions,
})

describe('findAtaRecipient', () => {
  it('resolves the owner of the creation against the merged keys, not the static ones', () => {
    const tx = txWithInstructions([
      { programId: 2, accounts: [0, 1, 4], programData: new Uint8Array() },
    ])

    expect(
      findAtaRecipient({ tx, keys, destination: keys[1] })?.toBase58()
    ).toBe(publicKeyFromSeed(4).toBase58())
  })

  it('returns undefined when the transaction creates no associated token account', () => {
    const tx = txWithInstructions([
      { programId: 1, accounts: [0, 1, 3], programData: new Uint8Array() },
    ])

    expect(findAtaRecipient({ tx, keys, destination: keys[1] })).toBeUndefined()
  })

  it('returns undefined when the only creation opens a different account than the destination', () => {
    const tx = txWithInstructions([
      { programId: 2, accounts: [0, 3, 4], programData: new Uint8Array() },
    ])

    expect(findAtaRecipient({ tx, keys, destination: keys[1] })).toBeUndefined()
  })

  it('picks the creation of the destination over an earlier unrelated one', () => {
    const tx = txWithInstructions([
      { programId: 2, accounts: [0, 3, 0], programData: new Uint8Array() },
      { programId: 2, accounts: [0, 1, 4], programData: new Uint8Array() },
    ])

    expect(
      findAtaRecipient({ tx, keys, destination: keys[1] })?.toBase58()
    ).toBe(publicKeyFromSeed(4).toBase58())
  })

  it('fails closed when the owner index is outside the resolved keys', () => {
    const tx = txWithInstructions([
      { programId: 2, accounts: [0, 1, 9], programData: new Uint8Array() },
    ])

    expect(() => findAtaRecipient({ tx, keys, destination: keys[1] })).toThrow()
  })

  it('fails closed when a program index is outside the resolved keys', () => {
    const tx = txWithInstructions([
      { programId: 9, accounts: [0, 1, 4], programData: new Uint8Array() },
    ])

    expect(() => findAtaRecipient({ tx, keys, destination: keys[1] })).toThrow()
  })
})

const senderTokenAccount = publicKeyFromSeed(10)
const walletBTokenAccount = publicKeyFromSeed(11)
const vaultWallet = publicKeyFromSeed(12)
const mint = publicKeyFromSeed(13)
const walletA = publicKeyFromSeed(14)
const walletATokenAccount = publicKeyFromSeed(15)
const thirdPartyPayer = publicKeyFromSeed(16)
const walletB = publicKeyFromSeed(17)

const transferKeys = [
  senderTokenAccount,
  walletBTokenAccount,
  vaultWallet,
  mint,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  thirdPartyPayer,
  walletA,
  walletATokenAccount,
  SystemProgram.programId,
]
const indexOf = (key: PublicKey) =>
  transferKeys.findIndex(candidate => candidate.equals(key))

const transferTx = (
  instructions: TW.Solana.Proto.RawMessage.IInstruction[]
): TW.Solana.Proto.RawMessage.IMessageLegacy => ({
  accountKeys: transferKeys.map(key => key.toBase58()),
  instructions,
})

const amountData = (type: TokenInstruction, amount: number) => {
  const data = new Uint8Array(9)
  data[0] = type
  new DataView(data.buffer).setBigUint64(1, BigInt(amount), true)
  return data
}

type TransferInstructionInput = {
  programId: PublicKey
  destination: PublicKey
}

const plainTransfer = ({
  programId,
  destination,
}: TransferInstructionInput): TW.Solana.Proto.RawMessage.IInstruction => ({
  programId: indexOf(programId),
  accounts: [
    indexOf(senderTokenAccount),
    indexOf(destination),
    indexOf(vaultWallet),
  ],
  programData: amountData(TokenInstruction.Transfer, 100),
})

const transferChecked = ({
  programId,
  destination,
}: TransferInstructionInput): TW.Solana.Proto.RawMessage.IInstruction => ({
  programId: indexOf(programId),
  accounts: [
    indexOf(senderTokenAccount),
    indexOf(mint),
    indexOf(destination),
    indexOf(vaultWallet),
  ],
  programData: Uint8Array.from([
    ...amountData(TokenInstruction.TransferChecked, 100),
    6,
  ]),
})

type AtaCreationInput = {
  ata: PublicKey
  owner: PublicKey
}

const ataCreation = ({
  ata,
  owner,
}: AtaCreationInput): TW.Solana.Proto.RawMessage.IInstruction => ({
  programId: indexOf(ASSOCIATED_TOKEN_PROGRAM_ID),
  accounts: [
    indexOf(thirdPartyPayer),
    indexOf(ata),
    indexOf(owner),
    indexOf(mint),
    indexOf(SystemProgram.programId),
    indexOf(TOKEN_PROGRAM_ID),
  ],
  programData: Uint8Array.from([1]),
})

type TokenAccountInput = {
  address: PublicKey
  owner: PublicKey
}

const tokenAccount = ({ address, owner }: TokenAccountInput): Account => ({
  address,
  mint,
  owner,
  amount: 1000n,
  delegate: null,
  delegatedAmount: 0n,
  isInitialized: true,
  isFrozen: false,
  isNative: false,
  rentExemptReserve: null,
  closeAuthority: null,
  tlvData: Buffer.alloc(0),
})

const mockTokenAccounts = (accounts: Account[]) => {
  vi.mocked(getAccount).mockImplementation(async (_connection, address) => {
    const account = accounts.find(candidate =>
      candidate.address.equals(address)
    )
    if (!account) throw new TokenAccountNotFoundError()
    return account
  })
}

const senderAccount = tokenAccount({
  address: senderTokenAccount,
  owner: vaultWallet,
})
const walletBAccount = tokenAccount({
  address: walletBTokenAccount,
  owner: walletB,
})

const getCoin = async ({ id }: CoinKey): Promise<Coin> => ({
  chain: Chain.Solana,
  id,
  decimals: 6,
  ticker: 'TKN',
})

const lookedUpAccounts = () =>
  vi.mocked(getAccount).mock.calls.map(([, address, , programId]) => ({
    address: address.toBase58(),
    programId: programId?.toBase58(),
  }))

describe('parseTokenInstruction', () => {
  beforeEach(() => {
    vi.mocked(getAccount).mockReset()
  })

  it('rejects a token instruction that is not a transfer before reading any account', async () => {
    const instruction = {
      programId: 1,
      accounts: [0, 1, 3],
      programData: amountData(TokenInstruction.Approve, 1),
    }

    await expect(
      parseTokenInstruction({
        tx: txWithInstructions([instruction]),
        instruction,
        keys,
        getCoin,
      })
    ).rejects.toThrow('Unsupported token instruction: Approve')
    expect(getAccount).not.toHaveBeenCalled()
  })

  it('reads a Token-2022 TransferChecked with the Token-2022 program and names the recipient wallet', async () => {
    mockTokenAccounts([senderAccount, walletBAccount])
    const instruction = transferChecked({
      programId: TOKEN_2022_PROGRAM_ID,
      destination: walletBTokenAccount,
    })

    const result = await parseTokenInstruction({
      tx: transferTx([instruction]),
      instruction,
      keys: transferKeys,
      getCoin,
    })

    expect(result).toMatchObject({
      transfer: {
        authority: vaultWallet.toBase58(),
        inAmount: '100',
        receiverAddress: walletB.toBase58(),
        inputCoin: { id: mint.toBase58() },
      },
    })
    expect(lookedUpAccounts()).toEqual([
      {
        address: senderTokenAccount.toBase58(),
        programId: TOKEN_2022_PROGRAM_ID.toBase58(),
      },
      {
        address: walletBTokenAccount.toBase58(),
        programId: TOKEN_2022_PROGRAM_ID.toBase58(),
      },
    ])
  })

  it('reads the destination of a legacy TransferChecked from account 2', async () => {
    mockTokenAccounts([senderAccount, walletBAccount])
    const instruction = transferChecked({
      programId: TOKEN_PROGRAM_ID,
      destination: walletBTokenAccount,
    })

    const result = await parseTokenInstruction({
      tx: transferTx([instruction]),
      instruction,
      keys: transferKeys,
      getCoin,
    })

    expect(result).toMatchObject({
      transfer: { receiverAddress: walletB.toBase58() },
    })
    expect(lookedUpAccounts()[1]).toEqual({
      address: walletBTokenAccount.toBase58(),
      programId: TOKEN_PROGRAM_ID.toBase58(),
    })
  })

  it('reads the destination of a plain Transfer from account 1, not the signing authority', async () => {
    mockTokenAccounts([senderAccount, walletBAccount])
    const instruction = plainTransfer({
      programId: TOKEN_PROGRAM_ID,
      destination: walletBTokenAccount,
    })

    const result = await parseTokenInstruction({
      tx: transferTx([
        instruction,
        ataCreation({ ata: walletATokenAccount, owner: walletA }),
      ]),
      instruction,
      keys: transferKeys,
      getCoin,
    })

    expect(result).toMatchObject({
      transfer: { receiverAddress: walletB.toBase58() },
    })
    expect(lookedUpAccounts()[1].address).toBe(walletBTokenAccount.toBase58())
  })

  it('names the owner from the creation of the destination when it does not exist yet', async () => {
    mockTokenAccounts([senderAccount])
    const instruction = plainTransfer({
      programId: TOKEN_PROGRAM_ID,
      destination: walletATokenAccount,
    })

    const result = await parseTokenInstruction({
      tx: transferTx([
        ataCreation({ ata: walletATokenAccount, owner: walletA }),
        instruction,
      ]),
      instruction,
      keys: transferKeys,
      getCoin,
    })

    expect(result).toMatchObject({
      transfer: { receiverAddress: walletA.toBase58() },
    })
  })

  it('never names the wallet from a creation of an account other than the destination', async () => {
    mockTokenAccounts([senderAccount])
    const instruction = plainTransfer({
      programId: TOKEN_PROGRAM_ID,
      destination: walletBTokenAccount,
    })

    await expect(
      parseTokenInstruction({
        tx: transferTx([
          ataCreation({ ata: walletATokenAccount, owner: walletA }),
          instruction,
        ]),
        instruction,
        keys: transferKeys,
        getCoin,
      })
    ).rejects.toThrow('Unable to determine recipient address')
  })

  it('propagates a failure other than a missing token account instead of guessing', async () => {
    vi.mocked(getAccount)
      .mockResolvedValueOnce(senderAccount)
      .mockRejectedValueOnce(new Error('rpc unavailable'))
    const instruction = plainTransfer({
      programId: TOKEN_PROGRAM_ID,
      destination: walletATokenAccount,
    })

    await expect(
      parseTokenInstruction({
        tx: transferTx([
          ataCreation({ ata: walletATokenAccount, owner: walletA }),
          instruction,
        ]),
        instruction,
        keys: transferKeys,
        getCoin,
      })
    ).rejects.toThrow('rpc unavailable')
  })
})
