import type { CorpusToken, TokenPayload } from '../token/types';
import { TokenType, type TokenTypeName } from '../vocabulary/tokenTypes';
import {
  tokenTypeId,
  pitchTypeId,
  velocityTypeId,
} from '../vocabulary/catalog';

export class TokenWriter {
  private readonly out: CorpusToken[] = [];

  emit(type: TokenTypeName, payload?: TokenPayload): void {
    const token: CorpusToken =
      payload === undefined
        ? { type, typeId: tokenTypeId(type) }
        : { type, typeId: tokenTypeId(type), payload };
    this.out.push(token);
  }

  emitPitch(pitch: number): void {
    const p = Math.max(0, Math.min(127, Math.round(pitch)));
    this.out.push({
      type: TokenType.Pitch,
      typeId: pitchTypeId(p),
      payload: p,
    });
  }

  emitVelocity(velocity: number): void {
    const v = Math.max(0, Math.min(127, Math.round(velocity)));
    this.out.push({
      type: TokenType.Velocity,
      typeId: velocityTypeId(v),
      payload: v,
    });
  }

  tokens(): CorpusToken[] {
    return this.out;
  }
}
